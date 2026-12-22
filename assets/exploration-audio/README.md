# OZONE / Exploration audio 01

Open index.html after extracting the folder to audition individual sounds. Click multiple tiles to layer them. The WAV files are the masters. All use 32 kHz, signed 16-bit PCM. Stereo beds preserve a broad sound field. Mono events and vehicle stems support positioning. The 20 loops repeat end to start without a silent pad. Use manifest.json for paths, duration in seconds, channel count, loop flags, line text and engine reference RPM.

## Suggested routing for o3-landscape

Keep the existing audio.js master, user gesture unlock, mute and category controls. Import bank.mjs from a served folder. Create banks inside the mixer where ctx and N are in scope. This is an optional example, separate from the live project.

    const {bank} = await import('./assets/exploration-audio/bank.mjs')
    const fx = bank(ctx,N.fx), amb = bank(ctx,N.amb), car = bank(ctx,N.car)
    const air = await amb.play('wind/breeze',{loop:true,gain:.06})
    air.set(.1,1.04)
    await fx.step('litter',false)
    await fx.hit(-.3,true)
    air.stop()

Start loops once. Call set(gain, rate, pan) on existing handles during updates. Pan ranges from -1 to 1. Apply distance attenuation separately. Preload likely one-shots using load(id). Stop unused loops before clearing cached buffers. Keep only nearby habitats decoded on mobile. Gate new events on category and mute settings. Lower gains to suit existing bus boosts. Suppress the equivalent synthesized layer when a sample is active. Fall back to synthesis if loading fails.

- Steps use the existing grass, litter, gravel, hard, rock, sand, mud and water keys plus wood and snow. Use one event per foot contact. Try 0.54 s walking or 0.31 s running.
- Blend adjacent engine RPM stems at equal power with playbackRate = currentRPM / stemRPM. Use throttle for gain, speed for rolling noise and relative airspeed for wind. Fade tyres to silence at rest. Pass clips include a pitch sweep, so pan through centre halfway and avoid applying Doppler twice.
- Use hit on contact onset. The helper limits reactions to one per 2.6 seconds per bank. Angry lines 10–12 are reserved for driving incidents and can be played directly. Keep chat localized over a quieter crowd. Trigger named calls at varied intervals.
- For island shores blend lake or surf with canopy and breeze. For wetlands use peepers, crickets and shallow steps. Fade toward ridge gusts and flight noise with altitude, then silence environmental audio in vacuum.

All effects are procedural. Voices use FFmpeg Flite (slt, rms, awb and kal16) with filtering and rate changes. Reactions are stylized synthetic readings. Wildlife cues are impressions for gameplay and unsuitable for species identification.
