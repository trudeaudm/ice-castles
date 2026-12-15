"""Draws the whole map marker set in one style: a frosted medallion with a coloured ring
(by family), a lit ice face and a bold inked glyph. Run: python3 make.py"""
import os, re
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'public', 'assets', 'art')
INK = '#123056'
S = f'stroke="{INK}" stroke-width="8" stroke-linejoin="round" stroke-linecap="round"'
S6 = f'stroke="{INK}" stroke-width="6" stroke-linejoin="round" stroke-linecap="round"'

# Ring colours by family: [light, mid, dark, outline]
RINGS = {
    'station': ['#6aa6f2', '#2859c0', '#5a48cc', '#143b87'],
    'facility': ['#4fb9cf', '#1f7f9c', '#215f92', '#11466b'],
    'sight': ['#ffd27a', '#f29a3a', '#d9612f', '#8a3d16'],
    'ride': ['#7fe6b5', '#22a878', '#157a6a', '#0d5347'],
    'water': ['#7fd4ff', '#1f8fe0', '#1c5fc4', '#0f3f8f'],
    'earth': ['#a6e37a', '#3f9f4a', '#2c7a52', '#1c5334'],
    'fire': ['#ffc65a', '#f2702b', '#d43a2a', '#8f2416'],
    'air': ['#e3f6ff', '#8fcdf0', '#5aa6dc', '#2c6ea8'],
    'spirit': ['#e7b8ff', '#9a5fe6', '#6a3fc8', '#40238a'],
}
FACES = {
    'water': ['#f4fcff', '#bfe9ff'], 'earth': ['#fbfff2', '#d6f2c4'], 'fire': ['#fffaf0', '#ffe2b8'],
    'air': ['#ffffff', '#dff3ff'], 'spirit': ['#fdf8ff', '#ead9ff'],
}

def frame(title, desc, family, body, crystals=False, shrink=1, clip=False):
    light, mid, dark, line = RINGS[family]
    f0, f1 = FACES.get(family, ['#ffffff', '#d4f2fb'])
    pts = ''
    if crystals:
        # Four ice crystals at the compass points: a Guardian's seal.
        for ang in (0, 90, 180, 270):
            pts += f'<path d="M128 2 L146 26 L128 50 L110 26 Z" fill="url(#gem)" stroke="{line}" stroke-width="5" stroke-linejoin="round" transform="rotate({ang} 128 128)"/><path d="M128 10 L128 42 M118 26 L138 26" stroke="#ffffff" stroke-width="3" opacity="0.7" stroke-linecap="round" transform="rotate({ang} 128 128)"/>'
    r_out, r_ring, r_face = (106, 92, 74) if crystals else (120, 104, 82)
    return f'''<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" role="img">
  <title>{title}</title>
  <desc>{desc}</desc>
  <defs>
    <linearGradient id="metal" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#f1fbff"/>
      <stop offset="0.45" stop-color="#8fcdea"/>
      <stop offset="1" stop-color="#d2f0fc"/>
    </linearGradient>
    <linearGradient id="ring" x1="0.2" y1="0" x2="0.8" y2="1">
      <stop offset="0" stop-color="{light}"/>
      <stop offset="0.55" stop-color="{mid}"/>
      <stop offset="1" stop-color="{dark}"/>
    </linearGradient>
    <linearGradient id="ice" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="{f0}"/>
      <stop offset="1" stop-color="{f1}"/>
    </linearGradient>
    <linearGradient id="gem" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffffff"/>
      <stop offset="1" stop-color="{light}"/>
    </linearGradient>
    <clipPath id="in"><circle cx="128" cy="128" r="{r_face - 3}"/></clipPath>
  </defs>
  <circle cx="128" cy="128" r="{r_out}" fill="url(#metal)" stroke="#5f9fc4" stroke-width="3"/>
  <circle cx="128" cy="128" r="{r_ring}" fill="url(#ring)" stroke="{line}" stroke-width="7"/>
  <path d="M{128 - r_ring + 14} 112 A{r_ring - 12} {r_ring - 12} 0 0 1 {128 + r_ring - 30} 62" fill="none" stroke="#ffffff" stroke-width="6" stroke-linecap="round" opacity="0.55"/>
  <circle cx="128" cy="128" r="{r_face}" fill="url(#ice)" stroke="#062b5d" stroke-width="7"/>
  <g clip-path="url(#in)"><ellipse cx="128" cy="{128 + r_face}" rx="{r_face}" ry="26" fill="#0a3a6a" opacity="0.10"/></g>
{pts}
  <g{f' transform="translate(128 128) scale({shrink}) translate(-128 -128)"' if shrink != 1 else ''}{' clip-path="url(#in)"' if clip else ''}>{body}
  </g>
</svg>
'''

import json
OLD = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'old.json')))
def old_body(name):
    """The glyph of an icon drawn before this set."""
    return OLD[name]

ICONS = {}
def icon(key, title, desc, family, body, crystals=False): ICONS[key] = (title, desc, family, body, crystals)
FITS = set()  # glyphs drawn before this set already sit inside the face

# ---- Guardians: the five elements ----
icon('realm-water', 'Water', 'A cresting wave: the Guardian of Water.', 'water', f'''
  <path d="M62 150 Q62 92 118 84 Q160 80 178 108 Q150 100 138 118 Q130 134 150 142 Q172 148 194 138 Q186 186 128 190 Q76 188 62 150 Z" fill="#2f9be8" {S}/>
  <path d="M82 152 Q88 116 124 104" fill="none" stroke="#bfe9ff" stroke-width="8" stroke-linecap="round"/>
  <path d="M118 84 Q160 80 178 108 Q150 100 138 118" fill="#ffffff" {S6}/>
  <circle cx="186" cy="84" r="7" fill="#ffffff" {S6}/><circle cx="166" cy="66" r="5" fill="#ffffff" {S6}/>''', True)
icon('realm-earth', 'Earth', 'A mountain crystal with a leaf: the Guardian of Earth.', 'earth', f'''
  <path d="M60 184 L104 96 L130 140 L150 112 L196 184 Z" fill="#5fae5a" {S}/>
  <path d="M104 96 L118 120 L104 132 L92 120 Z" fill="#ffffff" {S6}/>
  <path d="M150 112 L160 128 L150 136 L141 127 Z" fill="#ffffff" {S6}/>
  <path d="M60 184 L104 96 L112 184 Z" fill="#3d8a48" opacity="0.55"/>
  <path d="M128 62 Q152 62 152 84 Q130 86 128 62 Z" fill="#a6e37a" {S6}/>''', True)
icon('realm-fire', 'Fire', 'A bright flame: the Guardian of Fire.', 'fire', f'''
  <path d="M128 52 Q176 96 164 146 Q158 188 128 192 Q94 190 90 150 Q86 120 112 98 Q112 122 126 124 Q110 86 128 52 Z" fill="#ff7a2f" {S}/>
  <path d="M130 108 Q154 136 142 166 Q134 180 122 172 Q110 160 122 142 Q124 156 132 154 Q124 132 130 108 Z" fill="#ffd95a"/>
  <path d="M130 150 Q138 162 131 172 Q124 172 124 164 Q124 156 130 150 Z" fill="#fff6d0"/>''', True)
icon('realm-air', 'Air', 'A curling gust of wind: the Guardian of Air.', 'air', f'''
  <path d="M64 112 H150 Q176 112 176 90 Q176 70 156 70 Q140 70 138 86" fill="none" stroke="{INK}" stroke-width="22" stroke-linecap="round"/>
  <path d="M64 112 H150 Q176 112 176 90 Q176 70 156 70 Q140 70 138 86" fill="none" stroke="#7fc4f0" stroke-width="10" stroke-linecap="round"/>
  <path d="M76 146 H170 Q194 146 194 168 Q194 188 174 188 Q158 188 156 172" fill="none" stroke="{INK}" stroke-width="22" stroke-linecap="round"/>
  <path d="M76 146 H170 Q194 146 194 168 Q194 188 174 188 Q158 188 156 172" fill="none" stroke="#ffffff" stroke-width="10" stroke-linecap="round"/>
  <path d="M60 180 H120" fill="none" stroke="{INK}" stroke-width="18" stroke-linecap="round"/>
  <path d="M60 180 H120" fill="none" stroke="#bfe6fb" stroke-width="7" stroke-linecap="round"/>''', True)
icon('realm-spirit', 'Spirit', 'A shining star: the Guardian of Spirit.', 'spirit', f'''
  <path d="M128 50 Q136 112 206 128 Q136 144 128 206 Q120 144 50 128 Q120 112 128 50 Z" fill="#b987ff" {S}/>
  <path d="M128 84 Q132 120 172 128 Q132 136 128 172 Q124 136 84 128 Q124 120 128 84 Z" fill="#ffffff"/>
  <path d="M176 70 L181 82 L193 87 L181 92 L176 104 L171 92 L159 87 L171 82 Z" fill="#ffe08a" {S6}/>
  <circle cx="84" cy="176" r="7" fill="#ffe08a" {S6}/>''', True)

# ---- Castle Quest stations ----
icon('threshold', 'The Threshold', 'An ice gate, where Castle Quest begins.', 'station', old_body('threshold'))
icon('builders', 'Builder’s Monument', 'A monument of ice blocks.', 'station', old_body('builders'))
icon('throne', 'Winter Keeper Throne', 'A throne of ice.', 'station', old_body('throne'))
FITS.update(['threshold', 'builders', 'throne'])

# ---- Facilities ----
for key, title, desc in [('restrooms', 'Restrooms', 'Two guest figures.'), ('food', 'Food', 'A fork and knife.'), ('bar', 'Bar', 'A frosty mug.'),
                         ('tickets', 'Entrance and tickets', 'A ticket stub.'), ('gift', 'Gift shop', 'A wrapped gift.'), ('warming', 'Warming hut', 'A crackling fire.'),
                         ('firstaid', 'First aid', 'A red cross.'), ('exit', 'Exit', 'A doorway with an arrow leading out.')]:
    icon(key, title, desc, 'facility', old_body(key)); FITS.add(key)
icon('parking', 'Parking', 'A letter P.', 'facility', f'''
  <path d="M98 188 V72 H140 Q178 72 178 108 Q178 144 140 144 H124 V188 Z" fill="#2f8fd0" {S}/>
  <path d="M124 96 H138 Q152 96 152 108 Q152 120 138 120 H124 Z" fill="#f4fbff" {S6}/>''')
icon('info', 'Information', 'A letter i.', 'facility', f'''
  <circle cx="128" cy="82" r="15" fill="#2f8fd0" {S}/>
  <path d="M104 112 H140 V168 H154 V190 H102 V168 H116 V134 H104 Z" fill="#2f8fd0" {S}/>''')

# ---- Sights ----
icon('castle', 'The Ice Castle', 'Ice towers with flags.', 'sight', f'''
  <path d="M70 190 V120 L88 84 L106 120 V190 Z" fill="#bfe9ff" {S}/>
  <path d="M150 190 V120 L168 84 L186 120 V190 Z" fill="#7ec4ee" {S}/>
  <path d="M100 190 V104 L128 56 L156 104 V190 Z" fill="#e9f8ff" {S}/>
  <path d="M116 190 V158 Q128 138 140 158 V190 Z" fill="#2f8fd0" {S6}/>
  <path d="M128 56 V40 L146 47 L128 54" fill="#ff7a59" {S6}/>
  <path d="M112 112 L128 84 L128 130 Z" fill="#ffffff" opacity="0.8"/>''')
icon('photo', 'Photo spot', 'A camera.', 'sight', f'''
  <path d="M70 100 H98 L108 84 H148 L158 100 H186 Q194 100 194 108 V172 Q194 180 186 180 H70 Q62 180 62 172 V108 Q62 100 70 100 Z" fill="#ff8fb8" {S}/>
  <circle cx="128" cy="138" r="28" fill="#f4fbff" {S}/>
  <circle cx="128" cy="138" r="13" fill="#2f8fd0" {S6}/>
  <circle cx="122" cy="132" r="4" fill="#ffffff"/>
  <rect x="166" y="112" width="14" height="9" rx="3" fill="#ffe08a" stroke="{INK}" stroke-width="4"/>''')
icon('lantern', 'Lanterns', 'A glowing lantern.', 'sight', f'''
  <path d="M112 66 Q128 46 144 66" fill="none" {S}/>
  <rect x="104" y="66" width="48" height="14" rx="5" fill="#8a5a3c" {S6}/>
  <path d="M96 84 H160 L170 168 H86 Z" fill="#ffd95a" {S}/>
  <path d="M128 84 V168 M108 84 L102 168 M148 84 L154 168" stroke="{INK}" stroke-width="5" opacity="0.5"/>
  <path d="M128 104 Q144 124 136 142 Q130 152 122 146 Q114 136 124 124 Q124 134 130 132 Q124 118 128 104 Z" fill="#ff7a2f"/>
  <rect x="80" y="168" width="96" height="16" rx="6" fill="#8a5a3c" {S6}/>''')
icon('aviary', 'Bird aviary', 'A bird in flight.', 'sight', f'''
  <path d="M58 128 Q92 86 128 122 Q150 70 198 78 Q186 96 190 112 Q170 112 160 136 Q150 172 110 172 Q84 172 72 154 L52 160 L64 142 Z" fill="#59b7f0" {S}/>
  <path d="M128 122 Q150 70 198 78 Q168 92 150 134 Z" fill="#bfe9ff" {S6}/>
  <circle cx="84" cy="134" r="5" fill="{INK}"/>
  <path d="M110 172 L104 192 M124 170 L122 192" stroke="{INK}" stroke-width="6" stroke-linecap="round"/>''')
icon('butterfly', 'Butterfly garden', 'A butterfly.', 'sight', f'''
  <path d="M124 124 Q96 62 62 78 Q46 96 66 124 Q52 150 72 176 Q102 188 124 142 Z" fill="#ff8fb8" {S}/>
  <path d="M132 124 Q160 62 194 78 Q210 96 190 124 Q204 150 184 176 Q154 188 132 142 Z" fill="#b987ff" {S}/>
  <circle cx="84" cy="104" r="9" fill="#ffe08a"/><circle cx="172" cy="104" r="9" fill="#ffe08a"/>
  <circle cx="88" cy="154" r="7" fill="#ffffff"/><circle cx="168" cy="154" r="7" fill="#ffffff"/>
  <rect x="121" y="96" width="14" height="88" rx="7" fill="{INK}"/>
  <path d="M124 98 Q116 76 104 70 M132 98 Q140 76 152 70" fill="none" stroke="{INK}" stroke-width="6" stroke-linecap="round"/>''')
icon('deer', 'Deer sanctuary', 'A deer with antlers.', 'sight', f'''
  <path d="M100 104 Q84 84 88 58 M88 80 L70 70 M92 66 L104 54" fill="none" {S}/>
  <path d="M156 104 Q172 84 168 58 M168 80 L186 70 M164 66 L152 54" fill="none" {S}/>
  <path d="M84 112 L64 100 L74 126 Z" fill="#c98a5a" {S6}/><path d="M172 112 L192 100 L182 126 Z" fill="#c98a5a" {S6}/>
  <path d="M90 108 Q128 92 166 108 Q170 148 150 180 Q128 198 106 180 Q86 148 90 108 Z" fill="#c98a5a" {S}/>
  <path d="M114 168 Q128 156 142 168 Q140 186 128 188 Q116 186 114 168 Z" fill="#fff1dc"/>
  <ellipse cx="128" cy="170" rx="9" ry="6" fill="{INK}"/>
  <circle cx="110" cy="134" r="6" fill="{INK}"/><circle cx="146" cy="134" r="6" fill="{INK}"/>''')
icon('dragon', 'Dragon roost', 'A dragon’s head breathing fire.', 'sight', f'''
  <path d="M96 78 L84 50 L112 68 M130 70 L130 44 L148 68" fill="#ffe08a" {S6}/>
  <path d="M74 150 Q62 96 110 74 Q150 60 176 92 L198 110 Q206 124 192 132 L162 138 Q176 150 168 166 Q120 190 92 172 Z" fill="#3fbf7a" {S}/>
  <path d="M162 138 L196 132 L176 146 Z" fill="#ffffff" {S6}/>
  <circle cx="140" cy="100" r="11" fill="#ffe08a" {S6}/><ellipse cx="141" cy="100" rx="3" ry="8" fill="{INK}"/>
  <circle cx="186" cy="114" r="4" fill="{INK}"/>
  <path d="M84 134 L70 126 M88 154 L72 152" stroke="{INK}" stroke-width="6" stroke-linecap="round"/>
  <path d="M96 172 Q110 150 130 150" fill="none" stroke="#1f8f5a" stroke-width="7" stroke-linecap="round"/>''')
icon('yeti', 'Yeti', 'A big furry footprint.', 'sight', f'''
  <path d="M96 118 Q128 96 160 118 Q176 150 160 180 Q128 200 96 180 Q80 150 96 118 Z" fill="#e9f8ff" {S}/>
  <ellipse cx="78" cy="94" rx="12" ry="15" fill="#e9f8ff" {S}/>
  <ellipse cx="110" cy="74" rx="12" ry="16" fill="#e9f8ff" {S}/>
  <ellipse cx="146" cy="74" rx="12" ry="16" fill="#e9f8ff" {S}/>
  <ellipse cx="178" cy="94" rx="12" ry="15" fill="#e9f8ff" {S}/>
  <path d="M108 138 Q128 126 148 138 Q156 156 148 170 Q128 180 108 170 Q100 156 108 138 Z" fill="#9fd2f2"/>''')
icon('fairy', 'Fairy village', 'A toadstool house with a little door.', 'sight', f'''
  <path d="M100 126 H156 V184 Q128 194 100 184 Z" fill="#fff1dc" {S}/>
  <path d="M58 128 Q64 62 128 60 Q192 62 198 128 Q128 144 58 128 Z" fill="#ff6f7a" {S}/>
  <circle cx="98" cy="96" r="11" fill="#ffffff"/><circle cx="142" cy="84" r="9" fill="#ffffff"/><circle cx="168" cy="112" r="8" fill="#ffffff"/>
  <path d="M116 188 V160 Q128 144 140 160 V188 Z" fill="#8a5a3c" {S6}/>
  <circle cx="134" cy="172" r="3" fill="#ffe08a"/>
  <path d="M190 56 L194 66 L204 70 L194 74 L190 84 L186 74 L176 70 L186 66 Z" fill="#ffe08a" {S6}/>''')
icon('tundra', 'Polar tundra', 'A polar bear.', 'sight', f'''
  <circle cx="86" cy="88" r="18" fill="#f4fbff" {S}/><circle cx="170" cy="88" r="18" fill="#f4fbff" {S}/>
  <circle cx="86" cy="88" r="7" fill="#9fd2f2"/><circle cx="170" cy="88" r="7" fill="#9fd2f2"/>
  <path d="M72 128 Q72 78 128 78 Q184 78 184 128 Q184 186 128 190 Q72 186 72 128 Z" fill="#f4fbff" {S}/>
  <ellipse cx="128" cy="154" rx="28" ry="22" fill="#dff1fb"/>
  <ellipse cx="128" cy="144" rx="12" ry="8" fill="{INK}"/>
  <path d="M128 152 V164 M116 168 Q128 176 140 168" fill="none" stroke="{INK}" stroke-width="5" stroke-linecap="round"/>
  <circle cx="104" cy="120" r="6" fill="{INK}"/><circle cx="152" cy="120" r="6" fill="{INK}"/>''')

# ---- Rides ----
icon('sleigh', 'Horse-drawn sleigh rides', 'A sleigh.', 'ride', f'''
  <path d="M70 92 Q70 138 108 140 H168 Q190 138 192 108 L178 108 Q170 120 150 120 H132 V94 Q132 80 118 80 H96 Q84 80 70 92 Z" fill="#e8475b" {S}/>
  <path d="M96 80 H118 Q132 80 132 94 V108 H84 Q82 92 96 80 Z" fill="#ffd27a" {S6}/>
  <path d="M100 140 V164 M160 140 V164" stroke="{INK}" stroke-width="8" stroke-linecap="round"/>
  <path d="M64 164 H186 Q204 164 204 146" fill="none" stroke="{INK}" stroke-width="10" stroke-linecap="round"/>
  <path d="M70 92 Q58 84 58 70" fill="none" stroke="{INK}" stroke-width="8" stroke-linecap="round"/>''')
icon('tubing', 'Tubing hill', 'A snow tube sliding downhill.', 'ride', f'''
  <path d="M20 150 L236 206 L236 260 L20 260 Z" fill="#ffffff" {S6}/>
  <g transform="rotate(17 124 120)">
    <ellipse cx="124" cy="126" rx="58" ry="40" fill="#ff7a59" {S}/>
    <ellipse cx="124" cy="120" rx="24" ry="14" fill="#f4fbff" {S}/>
    <path d="M74 118 Q86 96 110 92" fill="none" stroke="#ffd2c4" stroke-width="8" stroke-linecap="round"/>
  </g>
  <path d="M176 70 H204 M168 88 H190" stroke="{INK}" stroke-width="7" stroke-linecap="round"/>''')
icon('slide', 'Ice slide', 'A slide of ice.', 'ride', f'''
  <path d="M84 66 V190 M112 66 V104" stroke="{INK}" stroke-width="9" stroke-linecap="round"/>
  <path d="M84 84 H112 M84 110 H100 M84 136 H96 M84 162 H96" stroke="{INK}" stroke-width="7" stroke-linecap="round"/>
  <path d="M106 70 H122 Q150 72 158 110 Q164 148 186 160 H204 V184 H180 Q144 176 136 124 Q132 96 106 96 Z" fill="#7ec4ee" {S}/>
  <path d="M122 80 Q142 86 148 112" fill="none" stroke="#e9f8ff" stroke-width="7" stroke-linecap="round"/>''')

if __name__ == '__main__':
    # Read the old glyphs before anything is written over.
    for key, (title, desc, family, body, crystals) in ICONS.items():
        shrink = 0.88 if crystals else 1 if key in FITS else 0.86
        open(os.path.join(OUT, f'icon-{key}.svg'), 'w').write(frame(title, desc, family, body, crystals, shrink, key == 'tubing'))
    # The park pin: a real pin, its tip on the spot.
    open(os.path.join(OUT, 'pin-park.svg'), 'w').write(f'''<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" role="img">
  <title>Park pin</title>
  <desc>A frosted map pin with a snowflake.</desc>
  <defs>
    <linearGradient id="body" x1="0.2" y1="0" x2="0.8" y2="1">
      <stop offset="0" stop-color="#7fd4ff"/><stop offset="0.55" stop-color="#2f8fe0"/><stop offset="1" stop-color="#3f5fd0"/>
    </linearGradient>
    <linearGradient id="ice" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#d4f2fb"/></linearGradient>
  </defs>
  <path d="M128 250 Q44 150 44 100 Q44 14 128 14 Q212 14 212 100 Q212 150 128 250 Z" fill="#f1fbff" stroke="#5f9fc4" stroke-width="3"/>
  <path d="M128 232 Q58 146 58 100 Q58 28 128 28 Q198 28 198 100 Q198 146 128 232 Z" fill="url(#body)" stroke="#143b87" stroke-width="7" stroke-linejoin="round"/>
  <path d="M76 92 Q82 50 124 42" fill="none" stroke="#ffffff" stroke-width="7" stroke-linecap="round" opacity="0.6"/>
  <circle cx="128" cy="100" r="52" fill="url(#ice)" stroke="#062b5d" stroke-width="7"/>
  <g stroke="{INK}" stroke-width="8" stroke-linecap="round" fill="none">
    <path d="M128 62 V138 M95 81 L161 119 M95 119 L161 81"/>
    <path d="M116 70 L128 80 L140 70 M116 130 L128 120 L140 130 M97 97 L108 88 L99 76 M159 103 L148 112 L157 124 M97 103 L108 112 L99 124 M159 97 L148 88 L157 76" stroke-width="6"/>
  </g>
  <circle cx="128" cy="100" r="7" fill="#7fd4ff" stroke="{INK}" stroke-width="5"/>
</svg>
''')
    print(len(ICONS) + 1, 'drawn')
