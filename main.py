import asyncio
import datetime
import glob
import json
import os
import re
import shutil
import zipfile
from urllib.parse import quote

import decky  # type: ignore
from settings import SettingsManager  # type: ignore

# YouTube video IDs are 11 characters from this set. Validating them keeps
# odd input out of file names and stops IDs that start with "-" from being
# read as yt-dlp options.
VIDEO_ID_RE = re.compile(r"^[A-Za-z0-9_-]{11}$")

# yt-dlp writes these while a download is in progress.
PARTIAL_SUFFIXES = (".part", ".ytdl", ".temp", ".tmp")

# Prefer WebM/Opus, which Steam's browser always plays, then any audio.
AUDIO_FORMAT = "bestaudio[ext=webm]/bestaudio"

SEARCH_RESULTS = 10
MAX_DURATION_SECONDS = 20 * 60


def is_video_id(value) -> bool:
    return isinstance(value, str) and bool(VIDEO_ID_RE.match(value))


def watch_url(video_id: str) -> str:
    return f"https://www.youtube.com/watch?v={video_id}"


class Plugin:
    yt_process: asyncio.subprocess.Process | None = None
    # Makes sure the search output isn't read by two concurrent readers at once.
    yt_process_lock = asyncio.Lock()
    music_path = f"{decky.DECKY_PLUGIN_RUNTIME_DIR}/music"
    cache_path = f"{decky.DECKY_PLUGIN_RUNTIME_DIR}/cache"
    bin_path = f"{decky.DECKY_PLUGIN_DIR}/bin"
    yt_dlp_path = f"{decky.DECKY_PLUGIN_DIR}/bin/yt-dlp"
    deno_path = f"{decky.DECKY_PLUGIN_DIR}/bin/deno"
    deno_zip_path = f"{decky.DECKY_PLUGIN_DIR}/bin/deno.zip"
    downloads_in_progress: set[str] = set()
    update_lock = asyncio.Lock()

    async def _main(self):
        self.settings = SettingsManager(
            name="config", settings_directory=decky.DECKY_PLUGIN_SETTINGS_DIR
        )
        os.makedirs(self.music_path, exist_ok=True)
        await asyncio.to_thread(self._prepare_binaries)

    async def _unload(self):
        if self.yt_process is not None and self.yt_process.returncode is None:
            self.yt_process.terminate()
            async with self.yt_process_lock:
                try:
                    await asyncio.wait_for(self.yt_process.communicate(), timeout=5)
                except asyncio.TimeoutError:
                    self.yt_process.kill()

    # ------------------------------------------------------------------ setup

    def _prepare_binaries(self):
        """Make yt-dlp executable and unpack Deno, which Decky downloads as a zip."""
        try:
            if os.path.isfile(self.yt_dlp_path) and not os.access(
                self.yt_dlp_path, os.X_OK
            ):
                os.chmod(self.yt_dlp_path, 0o755)
        except OSError as e:
            decky.logger.error(f"Could not make yt-dlp executable: {e}")

        if not os.path.isfile(self.deno_zip_path):
            return
        tmp_path = f"{self.deno_path}.tmp"
        try:
            with zipfile.ZipFile(self.deno_zip_path) as archive:
                with archive.open("deno") as src, open(tmp_path, "wb") as dst:
                    shutil.copyfileobj(src, dst)
            os.chmod(tmp_path, 0o755)
            os.replace(tmp_path, self.deno_path)
            decky.logger.info("Unpacked Deno for yt-dlp")
        except Exception as e:
            decky.logger.error(f"Could not unpack Deno: {e}")
            return
        try:
            # The unpacked binary is all we need; free ~40 MB.
            os.remove(self.deno_zip_path)
        except OSError as e:
            decky.logger.warning(f"Could not remove deno.zip: {e}")

    def _deno_available(self) -> bool:
        return os.path.isfile(self.deno_path) and os.access(self.deno_path, os.X_OK)

    def _yt_dlp_command(self, *args: str) -> list[str]:
        command = [self.yt_dlp_path, "--socket-timeout", "15"]
        if self._deno_available():
            # yt-dlp needs a JavaScript runtime to reliably read YouTube.
            command += ["--js-runtimes", f"deno:{self.deno_path}"]
        return command + list(args)

    def _env(self) -> dict[str, str]:
        env = dict(os.environ)
        env["DENO_DIR"] = f"{decky.DECKY_PLUGIN_RUNTIME_DIR}/deno-cache"
        env["DENO_NO_UPDATE_CHECK"] = "1"
        return env

    async def _run_yt_dlp(self, *args: str, timeout: float) -> tuple[int, str]:
        process = await asyncio.create_subprocess_exec(
            *self._yt_dlp_command(*args),
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.STDOUT,
            env=self._env(),
        )
        try:
            output, _ = await asyncio.wait_for(process.communicate(), timeout=timeout)
        except asyncio.TimeoutError:
            process.kill()
            await process.wait()
            return -1, "Timed out"
        return process.returncode or 0, output.decode(errors="replace")

    # --------------------------------------------------------------- settings

    async def set_setting(self, key, value):
        self.settings.setSetting(key, value)

    async def get_setting(self, key, default):
        return self.settings.getSetting(key, default)

    # ----------------------------------------------------------------- search

    async def search_yt(self, term: str):
        if self.yt_process is not None and self.yt_process.returncode is None:
            self.yt_process.terminate()
            async with self.yt_process_lock:
                await self.yt_process.communicate()
        # --flat-playlist lists results straight from the search page, without
        # opening every video. That makes results appear in a second or two;
        # the audio is only looked up for the song you play or pick.
        self.yt_process = await asyncio.create_subprocess_exec(
            *self._yt_dlp_command(
                f"ytsearch{SEARCH_RESULTS}:{term}",
                "--flat-playlist",
                "-j",
                "--match-filters",
                f"duration<?{MAX_DURATION_SECONDS}",
            ),
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.DEVNULL,
            env=self._env(),
            limit=10 * 1024**2,
        )

    async def next_yt_result(self):
        async with self.yt_process_lock:
            while True:
                if (
                    not self.yt_process
                    or not (output := self.yt_process.stdout)
                    or not (line := (await output.readline()).strip())
                ):
                    return None
                try:
                    entry = json.loads(line)
                except json.JSONDecodeError:
                    continue
                if is_video_id(entry.get("id")):
                    return self.entry_to_info(entry)

    @staticmethod
    def entry_to_info(entry):
        video_id = entry["id"]
        return {
            "id": video_id,
            "title": entry.get("title") or video_id,
            # 16:9 thumbnail that every video has.
            "thumbnail": f"https://i.ytimg.com/vi/{video_id}/mqdefault.jpg",
        }

    # ------------------------------------------------------------ saved songs

    def local_match(self, video_id: str) -> str | None:
        matches = [
            path
            for path in glob.glob(f"{self.music_path}/{video_id}.*")
            if os.path.isfile(path) and not path.endswith(PARTIAL_SUFFIXES)
        ]
        if not matches:
            return None
        return max(matches, key=os.path.getmtime)

    def local_url(self, path: str) -> str:
        # Decky serves the plugin's data folder over its local web server, so
        # Steam can play saved songs directly instead of receiving the whole
        # file as text.
        relative = os.path.relpath(path, decky.DECKY_PLUGIN_RUNTIME_DIR)
        return (
            "http://127.0.0.1:1337/plugins/"
            f"{quote(decky.DECKY_PLUGIN_NAME, safe='')}/data/{quote(relative)}"
        )

    async def single_yt_url(self, video_id: str):
        """Return a playable URL: the saved copy if there is one, else a stream."""
        if not is_video_id(video_id):
            return None
        local = self.local_match(video_id)
        if local is not None:
            return self.local_url(local)
        code, output = await self._run_yt_dlp(
            watch_url(video_id), "-f", AUDIO_FORMAT, "--print", "urls", timeout=90
        )
        urls = [line for line in output.splitlines() if line.startswith("http")]
        if code != 0 or not urls:
            decky.logger.warning(
                f"Could not get audio for {video_id}: {output.strip()[-500:]}"
            )
            return None
        return urls[0]

    async def is_saved(self, video_id: str) -> bool:
        return is_video_id(video_id) and self.local_match(video_id) is not None

    async def download_yt_audio(self, video_id: str) -> bool:
        if not is_video_id(video_id):
            return False
        if self.local_match(video_id) is not None:
            return True
        if video_id in self.downloads_in_progress:
            # Another request is already saving this song; wait for it.
            while video_id in self.downloads_in_progress:
                await asyncio.sleep(1)
            return self.local_match(video_id) is not None
        self.downloads_in_progress.add(video_id)
        try:
            os.makedirs(self.music_path, exist_ok=True)
            code, output = await self._run_yt_dlp(
                watch_url(video_id),
                "-f",
                AUDIO_FORMAT,
                "-o",
                "%(id)s.%(ext)s",
                "-P",
                self.music_path,
                "--no-mtime",
                "--no-progress",
                timeout=600,
            )
            if code != 0:
                decky.logger.warning(
                    f"Could not save {video_id}: {output.strip()[-500:]}"
                )
            return self.local_match(video_id) is not None
        finally:
            self.downloads_in_progress.discard(video_id)

    async def clear_downloads(self):
        for file in glob.glob(f"{self.music_path}/*"):
            if os.path.isfile(file):
                os.remove(file)

    # ----------------------------------------------------------------- yt-dlp

    async def get_tool_info(self):
        version = None
        if os.path.isfile(self.yt_dlp_path):
            code, output = await self._run_yt_dlp("--version", timeout=30)
            if code == 0:
                version = output.strip().splitlines()[-1]
        return {"ytDlpVersion": version, "deno": self._deno_available()}

    async def update_yt_dlp(self):
        async with self.update_lock:
            before = (await self.get_tool_info())["ytDlpVersion"]
            code, output = await self._run_yt_dlp("-U", timeout=180)
            after = (await self.get_tool_info())["ytDlpVersion"]
            if code != 0:
                decky.logger.error(f"yt-dlp update failed: {output.strip()[-800:]}")
            return {
                "ok": code == 0,
                "updated": bool(after and before != after),
                "version": after,
            }

    # ---------------------------------------------------------- music overrides

    async def export_cache(self, cache: dict):
        os.makedirs(self.cache_path, exist_ok=True)
        filename = f"backup-{datetime.datetime.now().strftime('%Y-%m-%d %H:%M')}.json"
        with open(f"{self.cache_path}/{filename}", "w") as file:
            json.dump(cache, file)

    async def list_cache_backups(self):
        return [
            file.split("/")[-1].rsplit(".", 1)[0]
            for file in glob.glob(f"{self.cache_path}/*.json")
        ]

    async def import_cache(self, name: str):
        path = os.path.join(self.cache_path, f"{os.path.basename(name)}.json")
        with open(path, "r") as file:
            return json.load(file)

    async def clear_cache(self):
        for file in glob.glob(f"{self.cache_path}/*"):
            if os.path.isfile(file):
                os.remove(file)
