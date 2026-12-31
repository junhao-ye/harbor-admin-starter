use axum::{
    Router,
    body::{Body, to_bytes},
    extract::{Request, State},
    http::StatusCode,
    middleware::{self, Next},
    response::{IntoResponse, Response},
};
use std::{sync::Arc, time::Duration};
use tokio::{sync::Semaphore, time::timeout};

const BODY_LIMIT: usize = 16 * 1024;

pub async fn is_reader(db: &sqlx::PgPool) -> Result<bool, sqlx::Error> {
    let limited: bool = sqlx::query_scalar(
        "SELECT current_user='harbor_reader'
                AND NOT (rolsuper OR rolcreatedb OR rolcreaterole OR rolbypassrls OR rolreplication)
                AND NOT has_schema_privilege('public','CREATE')
                AND NOT has_database_privilege(current_database(),'TEMP')
                AND current_setting('statement_timeout') = '3s'
             FROM pg_roles WHERE rolname=current_user",
    )
    .fetch_one(db)
    .await?;
    if !limited {
        return Ok(false);
    }
    for table in ["customers", "orders"] {
        let can_read: bool = sqlx::query_scalar(
              "SELECT has_table_privilege(current_user,$1,'SELECT')
                  AND NOT has_table_privilege(current_user,$1,'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')",
            )
            .bind(table)
            .fetch_one(db)
            .await?;
        if !can_read {
            return Ok(false);
        }
    }
    Ok(true)
}

pub fn protect(router: Router) -> Router {
    router
        .layer(middleware::from_fn_with_state(
            (Arc::new(Semaphore::new(16)), Duration::from_secs(5)),
            guard,
        ))
        .layer(middleware::map_response(harden))
}

async fn harden(mut response: Response) -> Response {
    if response.status().is_server_error() {
        response = response.status().into_response();
    }
    let headers = response.headers_mut();
    headers.insert("cache-control", "no-store".parse().unwrap());
    headers.insert("referrer-policy", "no-referrer".parse().unwrap());
    headers.insert("x-content-type-options", "nosniff".parse().unwrap());
    headers.insert(
        "content-security-policy",
        "default-src 'none'; frame-ancestors 'none'"
            .parse()
            .unwrap(),
    );
    response
}

async fn guard(
    State((slots, budget)): State<(Arc<Semaphore>, Duration)>,
    request: Request,
    next: Next,
) -> Response {
    let Ok(_permit) = slots.try_acquire() else {
        return StatusCode::SERVICE_UNAVAILABLE.into_response();
    };
    let work = async {
        let (parts, body) = request.into_parts();
        let Ok(bytes) = to_bytes(body, BODY_LIMIT).await else {
            return StatusCode::PAYLOAD_TOO_LARGE.into_response();
        };
        next.run(Request::from_parts(parts, Body::from(bytes)))
            .await
    };
    timeout(budget, work)
        .await
        .unwrap_or_else(|_| StatusCode::GATEWAY_TIMEOUT.into_response())
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::routing::get;
    use tower::ServiceExt;

    fn request(size: usize) -> Request {
        Request::new(Body::from(vec![0; size]))
    }

    #[tokio::test]
    async fn bounds_body_and_hardens_errors() {
        let app = protect(Router::new().route("/", get(|| async { "ok" })));
        let valid = app.clone().oneshot(request(BODY_LIMIT)).await.unwrap();
        assert_eq!(valid.status(), StatusCode::OK);
        let rejected = app.oneshot(request(BODY_LIMIT + 1)).await.unwrap();
        assert_eq!(rejected.status(), StatusCode::PAYLOAD_TOO_LARGE);
        for response in [valid, rejected] {
            assert_eq!(response.headers()["cache-control"], "no-store");
            assert_eq!(response.headers()["x-content-type-options"], "nosniff");
        }
    }

    #[tokio::test]
    async fn rejects_saturation_and_cancels_slow_handlers() {
        let slots = Arc::new(Semaphore::new(1));
        let app = Router::new()
            .route("/", get(std::future::pending::<StatusCode>))
            .layer(middleware::from_fn_with_state(
                (slots.clone(), Duration::from_millis(20)),
                guard,
            ));
        let held = slots.acquire().await.unwrap();
        let call = || timeout(Duration::from_secs(1), app.clone().oneshot(request(0)));
        assert_eq!(
            call().await.unwrap().unwrap().status(),
            StatusCode::SERVICE_UNAVAILABLE
        );
        drop(held);
        assert_eq!(
            call().await.unwrap().unwrap().status(),
            StatusCode::GATEWAY_TIMEOUT
        );
        assert_eq!(slots.available_permits(), 1);
    }

    #[tokio::test]
    async fn removes_internal_error_details() {
        let app = protect(Router::new().route(
            "/",
            get(|| async { (StatusCode::INTERNAL_SERVER_ERROR, "private detail") }),
        ));
        let res = app.oneshot(request(0)).await.unwrap();
        assert_eq!(res.status(), StatusCode::INTERNAL_SERVER_ERROR);
        assert_eq!(res.headers()["cache-control"], "no-store");
        assert!(to_bytes(res.into_body(), 100).await.unwrap().is_empty());
    }

    #[tokio::test]
    async fn app_can_read_but_not_write() {
        let db = sqlx::PgPool::connect(&std::env::var("DATABASE_URL").unwrap())
            .await
            .unwrap();
        assert!(
            is_reader(&db).await.unwrap(),
            "API must use the restricted role"
        );
        let error = sqlx::query("UPDATE customers SET active=active WHERE false")
            .execute(&db)
            .await
            .unwrap_err();
        assert_eq!(
            error.as_database_error().unwrap().code().as_deref(),
            Some("42501")
        );
    }
}
