import asyncio

from fastapi import APIRouter, Request, Response

from backend.song_care import SongArchive, from_archive

router = APIRouter()


@router.get("/api/songs/care", response_model=SongArchive)
async def song_care(request: Request):
    store = request.app.state.store
    path, library_id, version = store.path, store.state.library_id, store.library.content_version

    # Сериализация всей библиотеки тоже не должна задерживать команды показа.
    def read():
        archive = from_archive(path, library_id, version)
        return Response(archive.model_dump_json(), media_type="application/json", headers={"Cache-Control": "no-store"})

    return await asyncio.to_thread(read)
