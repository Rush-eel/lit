from fastapi import FastAPI

from .routes import auth as auth_routes
from .routes import journal as journal_routes
from .routes import journey as journey_routes
from .routes import plans as plans_routes
from .routes import progress as progress_routes
from .routes import sat as sat_routes
from .routes import settings as settings_routes
from .routes import solves as solves_routes
from .routes import sync as sync_routes
from .routes import tasks as tasks_routes
from .routes import today as today_routes


def create_app() -> FastAPI:
    app = FastAPI(title="lit")

    @app.get("/api/health")
    def health() -> dict:
        return {"ok": True}

    app.include_router(auth_routes.router)
    app.include_router(settings_routes.router)
    app.include_router(sync_routes.router)
    app.include_router(plans_routes.router)
    app.include_router(tasks_routes.router)
    app.include_router(today_routes.router)
    app.include_router(progress_routes.router)
    app.include_router(journal_routes.router)
    app.include_router(journey_routes.router)
    app.include_router(sat_routes.router)
    app.include_router(solves_routes.router)
    return app


app = create_app()
