"""Pydantic request/response models for the API."""

from __future__ import annotations

from typing import Any, Optional

from pydantic import BaseModel


class LoginRequest(BaseModel):
    email: str
    password: str


class RefreshRequest(BaseModel):
    refresh_token: str


class VerifyKeyRequest(BaseModel):
    api_key: str


class AuthResponse(BaseModel):
    access_token: str
    refresh_token: str
    user_id: str
    email: str


class ChatRequest(BaseModel):
    conversation_id: str
    message: str
    persona: str = "Formal"
    reasoning: str = "Balanced"


class ConversationCreate(BaseModel):
    title: str
    document_ids: list[str] = []


class ConversationRename(BaseModel):
    title: str


class ProfileUpdate(BaseModel):
    custom_gemini_key: Optional[str] = None
    name: Optional[str] = None


class UsageResponse(BaseModel):
    tpm: float
    rpm: float
    rpd: float
    tpm_limit: float
    rpm_limit: float
    rpd_limit: float


class SourceItem(BaseModel):
    index: int
    filename: str
    page_num: Any
    score: float
    content: str
