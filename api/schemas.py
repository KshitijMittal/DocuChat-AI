"""Pydantic request/response models for the API."""

from __future__ import annotations

from typing import Optional

from pydantic import BaseModel, Field


class LoginRequest(BaseModel):
    email: str = Field(max_length=320)
    password: str = Field(max_length=1024)


class RefreshRequest(BaseModel):
    refresh_token: str = Field(max_length=4096)


class VerifyKeyRequest(BaseModel):
    api_key: str = Field(max_length=512)


class AuthResponse(BaseModel):
    access_token: str
    refresh_token: str
    user_id: str
    email: str


class ChatRequest(BaseModel):
    conversation_id: str
    message: str = Field(max_length=20_000)
    persona: str = "Formal"
    reasoning: str = "Balanced"
    edit_message_id: Optional[str] = None
    message_id: Optional[str] = None
    assistant_message_id: Optional[str] = None


class ConversationCreate(BaseModel):
    title: str = Field(max_length=200)
    document_ids: list[str] = []


class ConversationRename(BaseModel):
    title: str = Field(max_length=200)


class ProfileUpdate(BaseModel):
    custom_gemini_key: Optional[str] = Field(default=None, max_length=512)
    name: Optional[str] = Field(default=None, max_length=100)
