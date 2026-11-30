"""FastAPI application entry point."""

from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from sqlalchemy import text
from .database import Base, SessionLocal, UPLOADS_DIR, engine
from .routers import analytics, foods, logs, targets
from .seed import seed_database


def ensure_food_columns() -> None:
    """Safely add new FoodItem columns if upgrading an existing SQLite database."""
    with engine.begin() as conn:
        cols = {row[1] for row in conn.execute(text("PRAGMA table_info(food_items)")).fetchall()}
        if "region" not in cols:
            conn.execute(text("ALTER TABLE food_items ADD COLUMN region VARCHAR(40) NOT NULL DEFAULT 'Everyday'"))
        if "key_ingredients" not in cols:
            conn.execute(text("ALTER TABLE food_items ADD COLUMN key_ingredients VARCHAR(240)"))
        if "food_outcome" not in cols:
            conn.execute(text("ALTER TABLE food_items ADD COLUMN food_outcome VARCHAR(260)"))


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(bind=engine)
    ensure_food_columns()
    db = SessionLocal()
    try:
        seed_database(db)
    finally:
        db.close()
    yield


app = FastAPI(
    title="NutriLedger — Diet Expense & Nutrition Analytics API",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/uploads", StaticFiles(directory=str(UPLOADS_DIR)), name="uploads")

app.include_router(foods.router)
app.include_router(logs.router)
app.include_router(targets.router)
app.include_router(analytics.router)


@app.get("/api/health")
def health_check():
    return {"status": "ok", "app": "NutriLedger"}
