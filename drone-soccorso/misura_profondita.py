"""Confronta la stima di profondita' (Depth Anything V2 Small, ONNX) con la profondita' vera di Gazebo, per tipo di ostacolo e distanza.
Uso: python misura_profondita.py imm  -> stampa tabella e scrive risultati.json
Metodo: la rete da' una profondita' relativa (inversa). Si fa un adattamento affine UNICO per scena sui pixel senza ostacolo
(sfondo, uguale alla scena vuota), come nei test standard di profondita' relativa, poi si guarda l'ostacolo:
 - visto: quota dei pixel dell'ostacolo dove la stima e' piu' vicina dello sfondo dietro di almeno il 30%
 - errore relativo medio della distanza stimata sui pixel dell'ostacolo."""
import sys, json, numpy as np, onnxruntime as o
from PIL import Image
imm = sys.argv[1]
S = o.InferenceSession('../modelli/depth_anything_v2_small.onnx', providers=['CPUExecutionProvider'])
M = np.array([0.485, 0.456, 0.406], 'f'); SD = np.array([0.229, 0.224, 0.225], 'f')
DIST = [4.0, 8.0, 12.0, 16.0]; ANG = [-28, -9, 9, 28]
def stima(rgb):
    H, W = rgb.shape[:2]
    im = Image.fromarray(rgb).resize((518, 392))
    x = ((np.asarray(im, 'f') / 255 - M) / SD).transpose(2, 0, 1)[None]
    d = S.run(None, {'pixel_values': x})[0][0]
    return np.asarray(Image.fromarray(d).resize((W, H), Image.BILINEAR))
vuoto_p = np.load(f'{imm}/vuoto_prof.npy'); vuoto_p = np.where(np.isfinite(vuoto_p), vuoto_p, 80.0).clip(0.2, 80)
ris = {}
for tipo in ("palo", "tronco", "ramo", "filo", "muro"):
    rgb = np.load(f'{imm}/{tipo}_rgb.npy'); gt = np.load(f'{imm}/{tipo}_prof.npy')
    gt = np.where(np.isfinite(gt), gt, 80.0).clip(0.2, 80)
    H, W = gt.shape
    maschera = (gt < vuoto_p - 0.3)                 # pixel dove la scena con ostacoli e' piu' vicina di quella vuota
    d = stima(rgb)
    sfondo = ~maschera & (gt < 60)
    # adattamento affine: d ~ a/gt + b sui pixel di sfondo
    A = np.stack([1 / gt[sfondo], np.ones(sfondo.sum())], 1); a, b = np.linalg.lstsq(A, d[sfondo], rcond=None)[0]
    z_stima = a / np.maximum(d - b, 1e-3)
    z_stima = np.clip(z_stima, 0.2, 80)
    for k, (dist, ang) in enumerate(zip(DIST, ANG)):
        zk = dist * np.cos(np.radians(ang))          # profondita' lungo l'asse della telecamera
        f = (W / 2) / np.tan(np.radians(100) / 2); cx = W / 2 - f * np.tan(np.radians(ang))
        mk = maschera & (np.abs(gt - zk) < 0.25 * zk + 0.3) & (np.abs(np.arange(W)[None, :] - cx) < 45)
        n = int(mk.sum())
        if n < 3:
            ris[f"{tipo}_{dist:g}"] = dict(tipo=tipo, dist=dist, pixel=n, visto=None, err_rel=None); continue
        zs = z_stima[mk]; zg = gt[mk]
        bg_vero = vuoto_p[mk]; bg_st = np.median(z_stima[~maschera & (np.abs(np.arange(W)[None, :] - cx) < 140)])
        ris[f"{tipo}_{dist:g}"] = dict(tipo=tipo, dist=dist, pixel=n,
            visto=round(float((zs < 0.7 * bg_st).mean()), 2), err_rel=round(float(np.mean(np.abs(zs - zg) / zg)), 2),
            z_vera=round(float(np.median(zg)), 1), z_stima=round(float(np.median(zs)), 1))
json.dump(ris, open('risultati.json', 'w'), indent=1)
print(f"{'ostacolo':8} {'dist':>5} {'pixel':>6} {'visto%':>7} {'err rel':>8} {'z vera':>7} {'z stima':>8}")
for v in ris.values():
    print(f"{v['tipo']:8} {v['dist']:5.0f} {v['pixel']:6d} {('-' if v['visto'] is None else int(100*v['visto'])):>7} {('-' if v['err_rel'] is None else v['err_rel']):>8} {v.get('z_vera','-'):>7} {v.get('z_stima','-'):>8}")
