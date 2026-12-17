import { useEffect, useRef, useState } from 'react';
import Stack from './components/Stack.jsx';
import TiltedCard, { TiltedCardLayer } from './components/TiltedCard.jsx';
import { tracks } from './tracks.js';
import './MusicPlayer.css';

const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
const isMusicOpen = () => document.getElementById('music-overlay')?.hidden === false;

export default function MusicPlayer() {
  const [top, setTop] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [started, setStarted] = useState(false); // the video has replaced the cover
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [length, setLength] = useState(0);
  const videos = useRef([]);
  const scrub = useRef(null);
  const resumeAfterSeek = useRef(null);
  const playWanted = useRef(null);
  const [videoSources, setVideoSources] = useState({});
  const [active, setActive] = useState(isMusicOpen);
  const [loadError, setLoadError] = useState('');
  const [buffering, setBuffering] = useState(false);
  const finishSeekRef = useRef(null);

  useEffect(() => {
    document.querySelectorAll('#music-root .tilted-card__img').forEach(image => {
      image.decode?.().catch(() => {});
    });
  }, []);

  useEffect(() => {
    const opened = () => setActive(true);
    const closed = () => {
      playWanted.current = null;
      resumeAfterSeek.current = null;
      scrub.current = null;
      videos.current.forEach((video) => video?.pause());
      setPlaying(false);
      setBuffering(false);
      setActive(false);
    };
    const released = (event) => finishSeekRef.current?.(event);
    document.addEventListener('portfolio:music-open', opened);
    document.addEventListener('portfolio:music-close', closed);
    window.addEventListener('pointerup', released);
    window.addEventListener('pointercancel', released);
    return () => {
      document.removeEventListener('portfolio:music-open', opened);
      document.removeEventListener('portfolio:music-close', closed);
      window.removeEventListener('pointerup', released);
      window.removeEventListener('pointercancel', released);
    };
  }, []);

  // Let the browser stream and seek using HTTP byte ranges. Fetching a whole
  // video into a Blob delayed playback until tens of megabytes had downloaded.
  useEffect(() => {
    if (!active) return;
    setLoadError('');
    setVideoSources((sources) => sources[top] ? sources : { ...sources, [top]: tracks[top].video });
  }, [top, active]);

  const resume = (video) => {
    if (!isMusicOpen() || playWanted.current !== video) return;
    video.play().catch((error) => {
      if (error.name !== 'AbortError') console.error('Could not resume the song:', error);
    });
  };

  const beginSeek = (event) => {
    event.stopPropagation();
    const video = videos.current[top];
    if (!video || !Number.isFinite(video.duration)) return;
    scrub.current = { video, resume: !video.paused || playWanted.current === video, time: video.currentTime };
    resumeAfterSeek.current = null;
  };

  const finishSeek = (event) => {
    event.stopPropagation();
    const session = scrub.current;
    if (!session) return;
    scrub.current = null;
    session.video.currentTime = session.time;
    setTime(session.time);
    if (session.resume) {
      resumeAfterSeek.current = session.video.seeking ? session.video : null;
      resume(session.video);
    }
  };
  finishSeekRef.current = finishSeek;

  const rewind = (video) => {
    if (!video) return;
    if (playWanted.current === video) playWanted.current = null;
    video.pause();
    video.currentTime = 0;
    setStarted(false);
  };

  const changeTrack = (next) => {
    setLoadError('');
    setBuffering(false);
    scrub.current = null;
    resumeAfterSeek.current = null;
    playWanted.current = null;
    rewind(videos.current[top]);
    setTop(next);
    setTime(0);
    const nextLength = videos.current[next]?.duration;
    setLength(Number.isFinite(nextLength) ? nextLength : 0);
    setPlaying(false);
    setFlipped(false);
  };

  // Drag the bar to choose where the song plays from, before or during playback.
  const seek = (event) => {
    // Stop just short of the end, or the song "finishes" and jumps back to 0:00.
    const video = videos.current[top];
    if (!video || !Number.isFinite(video.duration)) return;
    if (!scrub.current && !video.paused) resumeAfterSeek.current = video;
    const at = Math.min(Number(event.currentTarget.value), Math.max(0, length - 0.5));
    // Preview while dragging; send one seek to the video when released.
    // Repeated media seeks can cancel each other's range requests.
    if (scrub.current) scrub.current.time = at;
    else video.currentTime = at;
    setTime(at);
  };

  const togglePlay = (event) => {
    event.stopPropagation(); // don't flip the card as well
    const video = videos.current[top];
    if (!video || !isMusicOpen()) return;
    if (loadError) {
      setLoadError('');
      playWanted.current = video;
      setStarted(true);
      setBuffering(true);
      video.load();
    }
    resumeAfterSeek.current = null;
    if (video.paused) {
      playWanted.current = video;
      setStarted(true);
      setBuffering(video.readyState < 3);
      if (!video.getAttribute('src')) return; // onCanPlay starts it once loaded
      video.play().catch((error) => {
        if (error.name === 'AbortError' || !isMusicOpen() || playWanted.current !== video) return;
        console.error(`Could not play ${tracks[top].title}:`, error);
        playWanted.current = null;
        setPlaying(false);
        setStarted(false);
        setBuffering(false);
      });
    } else {
      playWanted.current = null;
      setBuffering(false);
      video.pause();
    }
  };

  const cards = tracks.map((song, i) => {
    const isTop = i === top;
    const isFlipped = isTop && flipped;
    const showVideo = isTop && started;
    const isPlaying = isTop && playing;

    return (
      <div key={song.title} className="song-card" inert={!isTop}>
        <TiltedCard
          imageSrc={song.cover}
          altText={`${song.title} by ${song.artist}`}
          containerWidth="100%"
          containerHeight="100%"
          imageWidth="100%"
          imageHeight="100%"
          radius={22}
          showTooltip={false}
          intro={false}
          flipped={isFlipped}
          onFlip={setFlipped}
          backContent={
            <div className="song-card-back">
              <p>{song.why}</p>
            </div>
          }
        >
          <video
            ref={(element) => { videos.current[i] = element; }}
            className={`song-card-video${showVideo ? ' is-on' : ''}`}
            src={videoSources[i]}
            poster={song.cover}
            preload={isTop && active ? 'auto' : 'none'}
            onWaiting={() => isTop && playWanted.current === videos.current[i] && setBuffering(true)}
            onPlaying={() => isTop && setBuffering(false)}
            onError={() => {
              if (!isTop || !isMusicOpen()) return;
              playWanted.current = null;
              resumeAfterSeek.current = null;
              setLoadError('Video could not load. Press play to retry.');
              setBuffering(false);
              setPlaying(false);
              setStarted(false);
            }}
            onLoadedMetadata={(event) => isTop && setLength(Number.isFinite(event.currentTarget.duration) ? event.currentTarget.duration : 0)}
            onDurationChange={(event) => isTop && setLength(Number.isFinite(event.currentTarget.duration) ? event.currentTarget.duration : 0)}
            onTimeUpdate={(event) => isTop && active && !scrub.current && setTime(event.currentTarget.currentTime)}
            onSeeked={(event) => {
              const video = event.currentTarget;
              if ((resumeAfterSeek.current === video || playWanted.current === video) && !scrub.current) {
                resumeAfterSeek.current = null;
                resume(video);
              }
            }}
            onCanPlay={(event) => {
              const video = event.currentTarget;
              if (isTop) setBuffering(false);
              if (playWanted.current === video && video.paused && !scrub.current) resume(video);
            }}
            playsInline
            onPlay={() => isTop && setPlaying(true)}
            onPause={(event) => {
              if (event.currentTarget.closest('.music-overlay')?.hidden) {
                playWanted.current = null;
                resumeAfterSeek.current = null;
                scrub.current = null;
              }
              // A seek may pause the media while a new range is buffered.
              // Only the user's pause button, closing, or changing songs clears play intent.
              const video = event.currentTarget;
              if (playWanted.current === video && !video.ended && !scrub.current) resume(video);
              if (isTop) setPlaying(false);
            }}
            onEnded={(event) => {
              if (!isTop) return;
              resumeAfterSeek.current = null;
              rewind(event.currentTarget);
              setTime(0);
              setPlaying(false);
            }}
          />
          {isTop && loadError && <TiltedCardLayer depth={14}><p className="song-card-error" role="status">{loadError}</p></TiltedCardLayer>}
          {isTop && buffering && !loadError && <TiltedCardLayer depth={14}><p className="song-card-error" role="status">Loading video…</p></TiltedCardLayer>}
          <TiltedCardLayer depth={14}>
            <span className="song-card-name">{song.title}</span>
          </TiltedCardLayer>
          <TiltedCardLayer depth={26}>
            <button
              type="button"
              className={`song-card-play${isPlaying ? ' is-playing' : ''}`}
              aria-label={`${isPlaying ? 'Pause' : 'Play'} ${song.title}`}
              tabIndex={isFlipped ? -1 : 0}
              onPointerDown={(event) => event.stopPropagation()}
              onClick={togglePlay}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d={isPlaying ? 'M7 5h3.5v14H7zM13.500 5H17v14h-3.500z' : 'M8 5l11 7-11 7z'} />
              </svg>
            </button>
          </TiltedCardLayer>
          {isTop && (
            <TiltedCardLayer depth={14} className="song-card-seek-layer">
              {/* Using the bar must not drag or flip the card underneath. */}
              <div
                className="song-card-seek"
                onPointerDown={(event) => event.stopPropagation()}
                onClick={(event) => event.stopPropagation()}
              >
                <span>{clock(time)}</span>
                <input
                  type="range"
                  min="0"
                  max={length || 1}
                  step="0.1"
                  value={Math.min(time, length || 0)}
                  disabled={!length}
                  tabIndex={isFlipped ? -1 : 0}
                  style={{ '--played': `${length ? (time / length) * 100 : 0}%` }}
                  aria-label={`Choose where ${song.title} plays from`}
                  aria-valuetext={`${clock(time)} of ${clock(length)}`}
                  onChange={seek}
                  onPointerDown={beginSeek}
                  onPointerUp={finishSeek}
                  onPointerCancel={finishSeek}
                />
                <span>{clock(length)}</span>
              </div>
            </TiltedCardLayer>
          )}
        </TiltedCard>
      </div>
    );
  });

  return (
    <div className="music-stack">
      <Stack cards={cards} layout="fan" radius={22} spread={0.8} shadow={false} onChange={changeTrack} />
    </div>
  );
}
