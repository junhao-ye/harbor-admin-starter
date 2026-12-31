mod security;
use axum::{Json, extract::State, http::StatusCode};
use sqlx::PgPool;
use utoipa::ToSchema;
use utoipa_axum::{router::OpenApiRouter, routes};

#[derive(serde::Serialize, ToSchema)]
struct Customer {
    id: i32,
    name: String,
    active: bool,
    #[schema(minimum = 0, maximum = 9_007_199_254_740_991_i64)]
    total: i64,
}

fn valid_totals(totals: impl Iterator<Item = i64>) -> bool {
    let mut remaining = (1_i64 << 53) - 1;
    for total in totals {
        if !(0..=remaining).contains(&total) {
            return false;
        }
        remaining -= total;
    }
    true
}

#[utoipa::path(get, path = "/api/customers", responses(
    (status = 200, body = [Customer]),
    (status = 413, description = "Request too large"),
    (status = 503, description = "Service unavailable"),
    (status = 504, description = "Request timed out")
))]
async fn customers(State(db): State<PgPool>) -> Result<Json<Vec<Customer>>, StatusCode> {
    let rows = sqlx::query_as!(
        Customer,
        r#"SELECT c.id, c.name, c.active, COALESCE(SUM(o.total),0)::bigint AS "total!"
           FROM customers c LEFT JOIN orders o ON o.customer_id = c.id
           GROUP BY c.id ORDER BY c.id"#
    )
    .fetch_all(&db)
    .await
    .map_err(|_| StatusCode::SERVICE_UNAVAILABLE)?;
    if !valid_totals(rows.iter().map(|row| row.total)) {
        return Err(StatusCode::SERVICE_UNAVAILABLE);
    }
    Ok(Json(rows))
}

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let (app, mut spec) = OpenApiRouter::new()
        .routes(routes!(customers))
        .split_for_parts();
    if std::env::args().nth(1).as_deref() == Some("schema") {
        spec.info = utoipa::openapi::Info::new("Harbor desk", "0.1.0");
        println!("{}", spec.to_pretty_json()?);
        return Ok(());
    }
    let pool = sqlx::postgres::PgPoolOptions::new()
        .max_connections(8)
        .acquire_timeout(std::time::Duration::from_secs(2))
        .connect(&std::env::var("DATABASE_URL")?)
        .await
        .map_err(|_| "database unavailable")?;
    if !security::is_reader(&pool).await.unwrap_or(false) {
        return Err("database role or permissions do not match the read-only profile".into());
    }
    let listener = tokio::net::TcpListener::bind("127.0.0.1:39171").await?;
    let server = axum::serve(listener, security::protect(app.with_state(pool)));
    if std::env::args().nth(1).as_deref() == Some("--supervised") {
        // The verifier owns the input pipe, even when Cargo runs across WSL.
        println!("listening");
        server
            .with_graceful_shutdown(async {
                let _ =
                    tokio::task::spawn_blocking(|| std::io::stdin().read_line(&mut String::new()))
                        .await;
            })
            .await?;
    } else {
        server.await?;
    }
    Ok(())
}

#[cfg(test)]
mod checks {
    use super::*;
    #[test]
    fn amounts_fit_browser_integers() {
        const MAX: i64 = 9_007_199_254_740_991;
        assert!(valid_totals([0, MAX].into_iter()));
        assert!(!valid_totals([-1].into_iter()));
        assert!(!valid_totals([MAX + 1].into_iter()));
        assert!(!valid_totals([MAX, 1].into_iter()));
    }

    #[tokio::test]
    async fn seeded_customers() {
        let db = PgPool::connect(&std::env::var("DATABASE_URL").unwrap())
            .await
            .unwrap();
        let orders: Vec<(String, i64)> = sqlx::query_as(
            "SELECT c.name, COUNT(o.id) FROM customers c
             LEFT JOIN orders o ON o.customer_id = c.id
             WHERE c.id IN (1, 6) GROUP BY c.id ORDER BY c.id",
        )
        .fetch_all(&db)
        .await
        .unwrap();
        assert_eq!(orders, [("Atlas Studio".into(), 2), ("Moss Lab".into(), 0)]);
        let rows = customers(State(db)).await.unwrap().0;
        assert_eq!(
            rows.iter().map(|c| (c.id, c.total)).collect::<Vec<_>>(),
            [(1, 100), (2, 100), (3, 900), (4, 65), (5, 1800), (6, 0)]
        );
        assert_eq!(rows.iter().filter(|c| c.active).count(), 3);
    }
}
