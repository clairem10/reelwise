# Reel narration

The app uses prerecorded, AI-generated narration for all 25 current Data 140 introductions. It is generated offline with Kokoro-82M (`af_heart`, American English) at a relaxed 0.90 generation speed. Complete ideas are spoken together, math notation is expressed in words, and the output is normalized to -18 LUFS with a -2 dB true-peak target.

## Playback

- **Listen** starts the saved recording from the beginning of the reel. Tap it again to turn the voice off.
- The main play/pause control pauses and resumes the voice and video together. Replay restarts both.
- The three former hosted narrated-video buttons now play the same improved voice with the app's existing reel visuals, in the feed. External Descript playback is no longer needed for narration.
- Each spoken idea has a timing segment; the existing animation is paced to match that segment instead of running ahead of the explanation.
- Switching reels, opening a dialog or transcript, changing tabs, hiding the page, or leaving the feed stops the voice. A failed audio request shows a retry message and never silently falls back to the old browser voice.
- Recordings load only after a user requests narration. Autoplay stays muted and respects reduced-motion settings.

## Deploy to the existing app

Deploy the updated source, including `public/narration/`, through the same GitHub/Vercel project. No new service, API key, environment variable, Python runtime on Vercel, Supabase migration, storage bucket, or per-play generation call is needed. Existing authentication, analytics, quizzes, bookmarks, and progress use the same backend.

Files in `public/narration/` are normal versioned static MP3 assets. The small `src/lib/narration-manifest.json` maps each current lesson to its recording and timing. It contains only public lesson scripts, never answer keys or user information. The player checks that the lesson's hook and transcript still match the recording; after a content edit it will request a new recording instead of speaking stale information.

## Regenerate recordings (development only)

Install `kokoro-onnx==0.6.1`, `soundfile==0.14.0`, and FFmpeg in a local development environment. Download `kokoro-v1.0.onnx` and `voices-v1.0.bin` from the upstream [model-files-v1.1 release](https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.1), keeping them outside the application repository.

```sh
python scripts/generate-narration.py --model /path/to/kokoro-v1.0.onnx --voices /path/to/voices-v1.0.bin
npm run typecheck
npm test
npm run build
```

The generator reads the original authored scripts in `scripts/curriculum-source.json`; speech-specific replacements preserve the math while avoiding literal readings of symbols. It writes MP3s and the manifest. Commit those outputs together. Remove old unreferenced recordings after checking the new output. The model weights, Python dependencies, and generation tools are not shipped to the browser or executed during deployment.

## Sources and license

- [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M): Apache-2.0 model, open-source synthetic voice.
- [kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx): MIT inference tools.
- Lesson scripts are the app's existing original Reelwise explanations, with equivalent spoken math expressions. This is synthetic narration, not a recording of an instructor or a cloned person's voice.
