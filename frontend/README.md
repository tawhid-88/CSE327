# CampusConnect frontend

The React/Vite frontend runs at `http://localhost:5174` and proxies `/api` requests to the Django backend at `http://127.0.0.1:8001`.

## Run locally

Start the backend in a separate terminal first. From the repository root:

```powershell
cd .\frontend
npm install
npm run dev
```

For complete setup—including Django, Google sign-in, and local Ollama/Qwen3-VL image extraction—see the [project README](../README.md).
