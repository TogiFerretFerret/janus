import uvicorn
import sqlite3
import uuid
import os
from fastapi import FastAPI, HTTPException, UploadFile, File, APIRouter
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from typing import List

# --- Configuration ---
DATABASE_FILE = "janus.db"
UPLOAD_DIR = "uploads"
FRONTEND_DIR = "frontend"
CONVERSATION_ID = "default" # Use a single, fixed ID for the one conversation

# --- Database Setup ---
def init_db():
    conn = sqlite3.connect(DATABASE_FILE)
    cursor = conn.cursor()
    # Conversation table now only holds one record
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS conversations (
        id TEXT PRIMARY KEY,
        log_primary_json TEXT NOT NULL,
        log_decoy_json TEXT NOT NULL
    )
    """)
    # Staged messages no longer need a conversation_id
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS staged_messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        encrypted_message_json TEXT NOT NULL
    )
    """)
    conn.commit()
    conn.close()
    os.makedirs(UPLOAD_DIR, exist_ok=True)
    os.makedirs(FRONTEND_DIR, exist_ok=True)

# --- Pydantic Models ---
class ConversationData(BaseModel):
    log_primary_json: str
    log_decoy_json: str

# Staged message model is simplified
class StagedMessage(BaseModel):
    encrypted_message_json: str

class StagedMessageResponse(BaseModel):
    id: int
    encrypted_message_json: str

# --- FastAPI App Initialization ---
app = FastAPI()
api_router = APIRouter(prefix="/api")

# --- API Endpoints for the Single Conversation ---

@api_router.post("/conversation")
def create_or_replace_conversation(data: ConversationData):
    conn = sqlite3.connect(DATABASE_FILE)
    cursor = conn.cursor()
    try:
        # Use INSERT OR REPLACE to handle both creation and reset
        cursor.execute(
            "INSERT OR REPLACE INTO conversations (id, log_primary_json, log_decoy_json) VALUES (?, ?, ?)",
            (CONVERSATION_ID, data.log_primary_json, data.log_decoy_json)
        )
        conn.commit()
    except sqlite3.Error as e:
        raise HTTPException(status_code=500, detail=f"Database error: {e}")
    finally:
        conn.close()
    return {"status": "created_or_replaced"}

@api_router.get("/conversation", response_model=ConversationData)
def get_conversation():
    conn = sqlite3.connect(DATABASE_FILE)
    cursor = conn.cursor()
    cursor.execute("SELECT log_primary_json, log_decoy_json FROM conversations WHERE id = ?", (CONVERSATION_ID,))
    row = cursor.fetchone()
    conn.close()
    if row is None:
        raise HTTPException(status_code=404, detail="Conversation not found. Please set one up.")
    return {"log_primary_json": row[0], "log_decoy_json": row[1]}

@api_router.put("/conversation")
def update_conversation(data: ConversationData):
    conn = sqlite3.connect(DATABASE_FILE)
    cursor = conn.cursor()
    cursor.execute("UPDATE conversations SET log_primary_json = ?, log_decoy_json = ? WHERE id = ?",
                   (data.log_primary_json, data.log_decoy_json, CONVERSATION_ID))
    conn.commit()
    if cursor.rowcount == 0:
        conn.close()
        raise HTTPException(status_code=404, detail="Conversation not found")
    conn.close()
    return {"status": "updated"}

# --- API Endpoints for File Handling ---

@api_router.post("/files")
async def upload_file(file: UploadFile = File(...)):
    file_id = str(uuid.uuid4())
    file_path = os.path.join(UPLOAD_DIR, file_id)
    try:
        with open(file_path, "wb") as buffer:
            content = await file.read()
            buffer.write(content)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Could not save file: {e}")
    return {"file_id": file_id}

@api_router.get("/files/{file_id}")
async def get_file(file_id: str):
    file_path = os.path.join(UPLOAD_DIR, file_id)
    if not os.path.exists(file_path):
        raise HTTPException(status_code=404, detail="File not found")
    return FileResponse(file_path)

# --- API Endpoints for Staged Messages ---

@api_router.post("/messages/stage")
def stage_message(message: StagedMessage):
    conn = sqlite3.connect(DATABASE_FILE)
    cursor = conn.cursor()
    try:
        cursor.execute(
            "INSERT INTO staged_messages (encrypted_message_json) VALUES (?)",
            (message.encrypted_message_json,)
        )
        conn.commit()
    except sqlite3.Error as e:
        raise HTTPException(status_code=500, detail=f"Database error staging message: {e}")
    finally:
        conn.close()
    return {"status": "staged"}

@api_router.get("/messages/stage", response_model=List[StagedMessageResponse])
def get_staged_messages():
    conn = sqlite3.connect(DATABASE_FILE)
    conn.row_factory = sqlite3.Row
    cursor = conn.cursor()
    cursor.execute("SELECT * FROM staged_messages")
    messages = cursor.fetchall()
    conn.close()
    return [dict(row) for row in messages]

@api_router.delete("/messages/stage/{message_id}")
def delete_staged_message(message_id: int):
    conn = sqlite3.connect(DATABASE_FILE)
    cursor = conn.cursor()
    cursor.execute("DELETE FROM staged_messages WHERE id = ?", (message_id,))
    conn.commit()
    if cursor.rowcount == 0:
        conn.close()
        raise HTTPException(status_code=404, detail="Staged message not found")
    conn.close()
    return {"status": "deleted"}

# Include the API router in the main application
app.include_router(api_router)

# Mount the static directory to serve frontend files
app.mount("/", StaticFiles(directory=FRONTEND_DIR, html=True), name="static")

# --- Main Execution ---
if __name__ == "__main__":
    init_db()
    uvicorn.run(app, host="0.0.0.0", port=8000)


