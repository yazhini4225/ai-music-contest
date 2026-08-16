import os
import wave
import struct
import math
import random
import array

def generate_backing_track(synth_filepath, drums_filepath, duration_sec, pace, genre):
    # Set standard WAV properties
    # 24000 Hz, 16-bit, Mono
    sample_rate = 24000
    num_samples = int(sample_rate * duration_sec)
    
    # Define tempo (BPM) based on pace
    bpm = 80 if pace == 'slow' else 130
    beats_per_sec = bpm / 60.0
    
    # Chord frequencies based on genre
    chords = {
        'epic': [[220.0, 261.63, 329.63], [174.61, 220.0, 261.63], [261.63, 329.63, 392.00], [196.00, 246.94, 293.66]],
        'electronic': [[110.0, 164.81, 261.63], [130.81, 196.00, 261.63], [146.83, 220.0, 293.66], [164.81, 246.94, 329.63]],
        'ambient': [[110.0, 164.81, 220.0], [130.81, 196.00, 261.63], [146.83, 220.0, 293.66], [164.81, 246.94, 329.63]],
        'rock': [[110.0, 164.81], [87.31, 130.81], [130.81, 196.00], [98.00, 146.83]]
    }
    
    selected_chords = chords.get(genre, chords['epic'])
    chord_duration_beats = 8 # change chord every 8 beats
    
    print(f"Generating {genre} ({pace}) - Synth: {synth_filepath} & Drums: {drums_filepath}...")
    
    chunk_size = 24000
    synth_accumulator = array.array('h')
    drums_accumulator = array.array('h')
    
    with wave.open(synth_filepath, 'w') as synth_file, wave.open(drums_filepath, 'w') as drums_file:
        synth_file.setparams((1, 2, sample_rate, num_samples, 'NONE', 'not compressed'))
        drums_file.setparams((1, 2, sample_rate, num_samples, 'NONE', 'not compressed'))
        
        for i in range(num_samples):
            t = i / float(sample_rate)
            beat_idx = int(t * beats_per_sec)
            chord_idx = int(beat_idx / chord_duration_beats) % len(selected_chords)
            current_chord = selected_chords[chord_idx]
            
            # 1. Synthesize chord pad
            pad_val = 0.0
            for freq in current_chord:
                pad_val += math.sin(2.0 * math.pi * freq * t)
                pad_val += 0.5 * math.sin(2.0 * math.pi * (freq * 2.0) * t)
                if genre in ['epic', 'ambient']:
                    pad_val += 0.4 * math.sin(2.0 * math.pi * (freq * 0.5) * t)
            
            pad_val = (pad_val / len(current_chord)) * 0.45
            
            sweep_freq = 0.1 if genre == 'ambient' else 0.2
            tremolo = 0.7 + 0.3 * math.sin(2.0 * math.pi * sweep_freq * t)
            pad_val *= tremolo
            
            # Add minor harmonics to synth track to make it richer for vocoding
            if genre == 'epic':
                pad_val += 0.1 * math.sin(2.0 * math.pi * (current_chord[0] * 3.0) * t)
            
            # 2. Drums/Beats
            beat_time = (t * beats_per_sec) % 1.0
            kick_val = 0.0
            snare_val = 0.0
            hat_val = 0.0
            
            if beat_time < 0.15:
                kick_freq = 130.0 * (1.0 - beat_time / 0.15) + 40.0
                kick_val = math.sin(2.0 * math.pi * kick_freq * beat_time) * math.exp(-12.0 * beat_time)
            
            eighth_beat_time = (t * beats_per_sec * 2) % 1.0
            if eighth_beat_time < 0.03:
                hat_val = random.uniform(-1.0, 1.0) * math.exp(-40.0 * eighth_beat_time) * 0.05
            
            current_beat_in_measure = beat_idx % 4
            if (current_beat_in_measure == 1 or current_beat_in_measure == 3) and beat_time < 0.2:
                noise = random.uniform(-1.0, 1.0)
                snare_val = noise * math.exp(-10.0 * beat_time) * 0.12
            
            beat_total = 0.0
            if genre == 'epic':
                beat_total = (kick_val * 0.45) + (snare_val * 0.3) + (hat_val * 0.1)
                if current_beat_in_measure == 0 and beat_time < 0.3:
                    beat_total += 0.35 * math.sin(2.0 * math.pi * 50.0 * beat_time) * math.exp(-6.0 * beat_time)
            elif genre == 'electronic':
                beat_total = (kick_val * 0.5) + (snare_val * 0.3) + (hat_val * 0.15)
            elif genre == 'rock':
                beat_total = (kick_val * 0.45) + (snare_val * 0.35) + (hat_val * 0.12)
            elif genre == 'ambient':
                if current_beat_in_measure == 0 and beat_time < 0.2:
                    beat_total = kick_val * 0.15
            
            # Normalization
            synth_sample = max(-1.0, min(1.0, pad_val * 0.95))
            drums_sample = max(-1.0, min(1.0, beat_total * 0.95))
            
            synth_accumulator.append(int(synth_sample * 32767))
            drums_accumulator.append(int(drums_sample * 32767))
            
            if len(synth_accumulator) >= chunk_size:
                synth_file.writeframes(synth_accumulator.tobytes())
                drums_file.writeframes(drums_accumulator.tobytes())
                synth_accumulator = array.array('h')
                drums_accumulator = array.array('h')
                
        if len(synth_accumulator) > 0:
            synth_file.writeframes(synth_accumulator.tobytes())
            drums_file.writeframes(drums_accumulator.tobytes())

def main():
    assets_dir = os.path.join(os.path.dirname(__file__), 'public', 'assets')
    if not os.path.exists(assets_dir):
        os.makedirs(assets_dir)
        
    genres = ['epic', 'electronic', 'ambient', 'rock']
    paces = ['slow', 'fast']
    duration = 185.0
    
    # Clean up old combined files to prevent confusion
    for genre in genres:
        for pace in paces:
            old_file = os.path.join(assets_dir, f"{genre}_{pace}.wav")
            if os.path.exists(old_file):
                os.remove(old_file)
                
            synth_file = os.path.join(assets_dir, f"{genre}_{pace}_synth.wav")
            drums_file = os.path.join(assets_dir, f"{genre}_{pace}_drums.wav")
            
            generate_backing_track(synth_file, drums_file, duration, pace, genre)
                
    print("All split backing tracks generated successfully.")

if __name__ == '__main__':
    main()
