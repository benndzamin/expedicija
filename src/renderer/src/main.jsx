import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import VozacScreen from "./screens/VozacScreen";
import "./index.css";

// Isti renderer služi i ekranu za vozača (drugi prozor, hash #vozac ili
// #vozac-skeniraj kad se odmah pokreće kamera).
const isVozac = window.location.hash.startsWith("#vozac");

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>{isVozac ? <VozacScreen /> : <App />}</React.StrictMode>,
);
