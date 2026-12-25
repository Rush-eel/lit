from fastapi import FastAPI

from .routes import auth as auth_routes
from .routes import plans as plans_routes
from .routes import settings as settings_routes
from .routes import sync as sync_routes


def create_app() -> FastAPI:
    app = FastAPI(title="lit")

    @app.get("/api/health")
    def health() -> dict:
        return {"ok": True}

    app.include_router(auth_routes.router)
    app.include_router(settings_routes.router)
    app.include_router(sync_routes.router)
    app.include_router(plans_routes.router)
    return app


app = create_app()
