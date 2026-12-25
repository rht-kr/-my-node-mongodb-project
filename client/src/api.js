const API_URL = (process.env.REACT_APP_API_URL || "http://localhost:4000").replace(/\/+$/, "");

export const apiFetch = (path, options = {}) => fetch(`${API_URL}${path}`, {
    ...options,
    credentials: "include"
});

export default API_URL;
