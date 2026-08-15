import React, { useState } from "react";
import Login from "./components/Login";
import Signup from "./components/Signup";
import "./App.css";

function App() {
  const [page, setPage] = useState("login");

  return (
    <div className="app">
      {page === "login" ? (
        <Login onSignup={() => setPage("signup")} />
      ) : (
        <Signup onLogin={() => setPage("login")} />
      )}
    </div>
  );
}

export default App;