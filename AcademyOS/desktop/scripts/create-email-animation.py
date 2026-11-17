"""Generate the small, decorative AcademyOS email animation (no external assets)."""
from PIL import Image, ImageDraw
import math
from pathlib import Path

frames = []
for frame in range(48):
    im = Image.new('RGB', (640, 280), '#edf3ec')
    d = ImageDraw.Draw(im)
    t = frame / 48 * math.tau
    # Calm orbit lines, a floating school book, and softly moving satellites.
    d.ellipse((192, 12, 448, 268), outline='#d8e5d6', width=2)
    d.ellipse((218, 38, 422, 242), outline='#d8e5d6', width=2)
    y = round(5 * math.sin(t))
    d.rounded_rectangle((258, 78+y, 382, 202+y), radius=34, fill='#285b49')
    d.line([(286, 115+y),(301, 115+y),(320, 124+y),(339, 115+y),(354, 115+y),(354, 159+y),(339, 159+y),(320, 169+y),(301, 159+y),(286, 159+y),(286, 115+y)],fill='#f5f7ef',width=4,joint='curve')
    d.line((320,124+y,320,168+y),fill='#f5f7ef',width=4)
    for offset, color, radius in [(0,'#8ca785',7),(2.2,'#c8aa6e',5),(4.4,'#285b49',4)]:
        x = 320 + 128 * math.cos(t + offset)
        sy = 140 + 128 * math.sin(t + offset)
        d.ellipse((x-radius,sy-radius,x+radius,sy+radius),fill=color)
    frames.append(im.resize((320,140),Image.Resampling.LANCZOS))
target = Path(__file__).resolve().parents[1] / 'public/email-assets/school-welcome-v1.gif'
frames[0].save(target,save_all=True,append_images=frames[1:],duration=80,loop=0,optimize=True)
print(f'Generated {target.name}: {target.stat().st_size:,} bytes')
