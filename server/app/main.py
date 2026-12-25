from fastapi import FastAPI


def create_app() -> FastAPI:
    app = FastAPI(title="lit")

    @app.get("/api/health")
    def health() -> dict:
        return {"ok": True}

    return app


app = create_app()
