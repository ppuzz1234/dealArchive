import React from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App.jsx";
import "pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css"; // 전체 글꼴 — Pretendard(필요한 글자 묶음만 내려받는다)
import "./styles.css";

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>
);
