import { createRoot } from "react-dom/client";
import { customers } from "./api";
import { Screen } from "./screen";
import "./style.css";
const target = document.getElementById("root");
if (!target) {
  throw new Error("Missing root");
}
const root = createRoot(target);
root.render(<p role="status">載入中</p>);
void customers("")
  .then((rows) => root.render(<Screen rows={rows} />))
  .catch(() => root.render(<p role="alert">暫時無法載入客戶</p>));
