import { IconPlayerPlayFilled } from "@tabler/icons-react";
import { useState } from "react";
import { fileUrl } from "../../ipc";
import { registerViewer } from "../../registry/viewers";
import { registerBadge } from "../../registry/badges";
import { isMovie, MOVIE_EXTENSIONS } from "../../state/media";
import { useAppStore } from "../../state/store";
import "./movies.css";

export function registerMovies() {
  for (const ext of MOVIE_EXTENSIONS) registerViewer(ext, MoviePlayer);
  registerBadge({
    id: "movie",
    component: ({ path, place }) => place === "cell" && isMovie(path)
      ? <IconPlayerPlayFilled className="movie-mark" size={14} aria-label="Movie" />
      : null,
  });
}

function MoviePlayer({ path }: { path: string }) {
  const poster = useAppStore((s) => s.thumbs[path]);
  const [failed, setFailed] = useState(false);
  return (
    <div className="viewer-canvas movie-player">
      {failed ? <span role="alert">This movie couldn’t be played.</span> : (
        <video
          aria-label="Movie"
          controls
          playsInline
          preload="metadata"
          poster={poster ? fileUrl(poster) : undefined}
          src={fileUrl(path)}
          onError={() => setFailed(true)}
        />
      )}
    </div>
  );
}
