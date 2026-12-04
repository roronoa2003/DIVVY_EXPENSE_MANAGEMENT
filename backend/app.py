"""FastAPI application entry point."""
import subprocess

from fastapi import APIRouter, FastAPI, Request
from fastapi.responses import JSONResponse
from mysql.connector import Error as MySQLDatabaseError

from .api.routes import (
    auth as auth_routes,
    divpal as divpal_routes,
    groups as group_routes,
    invites as invite_routes,
    meta as meta_routes,
    reminders as reminder_routes,
)
from .core.errors import RequestError

app = FastAPI(title='Divvy Expense Management API')
api_router = APIRouter(prefix='/api')


@app.exception_handler(RequestError)
async def request_error_handler(request: Request, error: RequestError):
    return JSONResponse(status_code=error.status, content={'error': str(error)})


async def database_unavailable_handler(request: Request, error: Exception):
    return JSONResponse(
        status_code=503,
        content={'error': 'Cannot reach the local database. Start it with: python3 database/scripts/db.py up'},
    )


app.add_exception_handler(subprocess.SubprocessError, database_unavailable_handler)
app.add_exception_handler(MySQLDatabaseError, database_unavailable_handler)

for route_module in (
    auth_routes,
    divpal_routes,
    group_routes,
    invite_routes,
    meta_routes,
    reminder_routes,
):
    api_router.include_router(route_module.router)

app.include_router(api_router)
app.include_router(meta_routes.health_router)
