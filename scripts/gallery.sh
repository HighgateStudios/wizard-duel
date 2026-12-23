#!/usr/bin/env bash
# The set of pictures used to review the whole game.   ./wd run bash scripts/gallery.sh [folder]
cd "$(dirname "$0")/.."
OUT=${1:-shots/gallery}
F1='__wd.input({fire1:true})' F2='__wd.input({fire2:true})' F0='__wd.input({fire1:false,fire2:false})'
s() { node scripts/shot.mjs --size 1280x720 --out "$OUT" "$@" | grep -iE 'BLANK|error' ; }
s --url '/?shot=1' --step 1 --snap 01_menu &
s --url '/?shot=1&wizard=red&bot=0&hud=0' --step 0.5 \
  --eval '__wd.look(-26,13,29,2,0,-6)' --snap 02_overview --eval '__wd.look(0,1.7,15,0,2.2,-10)' --snap 03_square \
  --eval '__wd.look(-20,1.8,-14,-8,2.5,-22)' --snap 04_northwest --eval '__wd.look(20,1.8,22,8,2,8)' --snap 05_southeast --eval '__wd.look(-24,5.2,-29.4,10,4.4,-29)' --snap 06_wallwalk --eval '__wd.look(6,1.8,-14,0,4,-30)' --snap 07_gate &
wait
s --url '/?shot=1&wizard=blue&bot=0' --step 0.6 --eval '__wd.put(0,3,0,16,-1,1.6,0),__wd.put(1,-2,0,3,3,1.6,16)' --step 1 --snap 10_blue_idle --eval "$F1" --step 0.10 --snap 11_blue_bolt --step 0.2 --eval "$F0" --step 1 \
  --eval "$F2" --step 0.35 --snap 12_blue_wave --eval "$F0" --step 0.5 --snap 13_wave_hits --key p --step 0.05 --snap 14_wave_pixel &
s --url '/?shot=1&wizard=red&bot=0' --step 0.6 --eval '__wd.put(1,-2,0,12,-9.4,2,-8),__wd.put(0,-5,0,2,-2,1.5,12)' --step 1 --snap 20_red_idle --eval "$F1" --step 0.12 --eval "$F0" --step 0.06 --snap 21_red_fireball --step 0.35 --snap 22_fireball_hits --step 1 \
  --eval "$F2" --step 0.6 --snap 23_red_flame --key p --step 0.05 --snap 24_flame_pixel &
wait
B='(()=>{const g=__wd.game,h=g.structures.list.find(s=>s.def.name=="house_a");window.C=[(h.min.x+h.max.x)/2,(h.min.z+h.max.z)/2];const k=Math.sign(-C[1])||1;__wd.put(1,C[0]+2.5,0,C[1]+k*9,C[0],1.6,C[1]);__wd.look(C[0]+4.6,3.2,C[1]+k*5.6,C[0]-1.5,1.9,C[1])})()'
s --url '/?shot=1&wizard=red&bot=0&hud=0' --step 0.6 --eval "$B" --step 0.2 --snap 30_house_before --eval "$F1" --step 0.1 --eval "$F0" --step 0.55 --snap 31_house_hit --step 8 --snap 32_house_8s --step 14 --snap 33_house_22s --step 22 --snap 34_house_44s --key p --step 0.05 --snap 35_house_pixel &
s --url '/?shot=1&wizard=blue&bot=0&hud=0' --step 0.6 --eval '(()=>{const g=__wd.game,h=g.structures.list.find(s=>s.def.name=="house_a");for(const e of h.els)if(e.idx%2)g.structures.heat(e,3);const x=(h.min.x+h.max.x)/2,z=(h.min.z+h.max.z)/2,k=Math.sign(-z)||1;__wd.put(0,x+1,0,z+k*10,x,2,z);__wd.look(x+4.6,3.2,z+k*5.6,x-1.5,1.9,z)})()' --step 4 --snap 40_douse_before --eval "$F2" --step 0.5 --snap 41_douse_wave --eval "$F0" --step 0.4 --snap 42_douse_steam --step 1.2 --eval "$F2" --step 0.2 --eval "$F0" --step 1.6 --snap 43_douse_after &
wait
s --url '/?shot=1&wizard=red&bot=0&hud=0&only=wall_a,house_c' --step 0.6 --eval '__wd.put(1,-5,0,9,-5,1.6,0),__wd.look(-11,2.6,9,-4.6,1.8,0)' --eval "$F1" --step 3.2 --eval "$F0" --step 0.3 --snap 50_wall_hit --step 7 --snap 51_wall_open &
s --url '/?shot=1&wizard=blue&bot=0&hud=0' --step 0.6 --eval '__wd.look(0.6,1.6,11.5,-0.2,1.3,6)' --eval '__wd.put(1,1.3,0,7,0.6,1.5,12),__wd.put(0,-1.3,0,7.2,-0.2,1.5,12)' --step 0.4 --snap 60_wizards \
  --eval '__wd.put(1,8,0,-6,8,1.5,0),__wd.put(0,-0.5,0,3,1.2,1.5,12),__wd.look(2.6,1.4,9.5,0.3,1.1,5.6),__wd.input({fwd:1,sprint:true})' --step 0.33 --snap 61_run --eval '__wd.put(0,-0.5,0,3,1.2,1.5,12),__wd.input({fwd:1,sprint:true,jump:true})' --step 0.3 --snap 62_jump \
  --eval '__wd.input({fwd:0,sprint:false,jump:false}),__wd.put(0,0.2,0,6,1.4,1.5,12)' --step 0.5 --eval "$F1" --step 0.12 --snap 63_cast --eval "$F0" --step 0.8 --eval "$F2" --step 0.12 --snap 64_cast_heavy --eval "$F0" --step 1 \
  --eval '__wd.game.wizards[1].hp=1,__wd.put(1,0.6,0,5.5,2,1.4,9),__wd.put(0,-5,0,5.5,0.6,1.2,5.5)' --step 0.1 --eval "$F1" --step 0.3 --eval "$F0" --step 0.15 --snap 65_die --step 0.6 --snap 66_dead &
wait
ls "$OUT" | wc -l
