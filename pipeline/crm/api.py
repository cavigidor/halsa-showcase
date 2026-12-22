"""The CRM as a small FastAPI service.

    uvicorn pipeline.crm.api:app      then open http://127.0.0.1:8000/docs
"""
from __future__ import annotations

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict

from .. import params as P
from ..synth import generate
from .service import Crm, CrmError


class FollowUp(BaseModel):
    model_config = ConfigDict(extra="forbid")
    due: str
    purpose: str = "sales"
    next: str = ""
    owner: str = ""


class Interaction(BaseModel):
    model_config = ConfigDict(extra="forbid")
    on: str
    channel: str
    purpose: str = "sales"
    outcome: str = ""
    next: str = ""
    owner: str = ""
    note: str = ""
    followup: FollowUp | None = None


def seeded(data: dict) -> Crm:
    crm = Crm(data["customers"], P.CRM_TODAY)
    for x in data["crm"]["interactions"]:
        crm.log(x["code"], **{k: v for k, v in x.items() if k not in ("id", "code")})
    for f in data["crm"]["followups"]:
        crm.set_followup(f["code"], **{k: v for k, v in f.items() if k != "code"})
    return crm


def create_app(crm: Crm) -> FastAPI:
    app = FastAPI(title="Halsa CRM demo (synthetic data)")

    @app.exception_handler(CrmError)
    async def refused(_: Request, error: CrmError):
        return JSONResponse({"error": error.code}, status_code=error.status)

    @app.get("/customers/{code}")
    def customer(code: str):
        if code not in crm.customers:
            raise CrmError(404, "customer_not_found")
        return {"code": code, "coverage": "incomplete", "followup": crm.followup(code),
                "interactions": crm.interactions(code)}

    @app.get("/followups")
    def followups():
        return crm.followups()

    @app.post("/customers/{code}/interactions", status_code=201)
    def log(code: str, body: Interaction):
        crm.log(code, **body.model_dump())
        return customer(code)

    @app.put("/customers/{code}/followup")
    def plan(code: str, body: FollowUp):
        return crm.set_followup(code, **body.model_dump())

    @app.delete("/customers/{code}/followup", status_code=204)
    def clear(code: str):
        crm.clear_followup(code)

    return app


def __getattr__(name):                                        # build the seeded app only when a server asks for it
    if name == "app":
        return create_app(seeded(generate()))
    raise AttributeError(name)
