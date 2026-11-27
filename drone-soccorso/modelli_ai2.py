"""Modelli della prova 3D AI2, letti SOLO da ai2/modelli_in_uso.txt.

  python3 modelli_ai2.py            controlla il file e stampa la carta d'identita' di ogni modello
  python3 modelli_ai2.py pilota     stampa solo il percorso del pilota (lo usa prova_3d.sh)

Se un file indicato manca, si ferma con: "manca il file X indicato in modelli_in_uso.txt".
Carta d'identita': nome, dimensione, impronta SHA-256 (la stessa di certutil -hashfile <file> SHA256
in Windows) e numero di parametri addestrati.
"""
import hashlib
import os
import sys
import zipfile

QUI = os.path.dirname(os.path.abspath(__file__))
FILE = os.path.join(QUI, "modelli_in_uso.txt")
NECESSARI = ("pilota", "occhi", "occhi_json", "stato", "stato_json", "pose_landmarker")


def leggi(file=FILE, necessari=NECESSARI):
    """{nome: percorso assoluto} dalle righe "nome = percorso" (relative ad ai2). Si ferma se manca qualcosa."""
    if not os.path.exists(file):
        raise SystemExit(f"ERRORE: manca il file {file}, che dice quali modelli usare")
    modelli = {}
    for n, riga in enumerate(open(file, encoding="utf-8"), 1):
        riga = riga.strip()
        if not riga or riga.startswith("#"):
            continue
        if "=" not in riga:
            raise SystemExit(f"ERRORE: riga {n} di modelli_in_uso.txt non e' nella forma nome = percorso: {riga}")
        nome, percorso = (x.strip() for x in riga.split("=", 1))
        modelli[nome] = os.path.normpath(os.path.join(QUI, percorso.replace("\\", os.sep)))
    for nome in necessari:
        if nome not in modelli:
            raise SystemExit(f"ERRORE: in modelli_in_uso.txt manca la riga \"{nome} = ...\"")
    for nome, percorso in modelli.items():
        if not os.path.exists(percorso):
            raise SystemExit(f"ERRORE: manca il file {os.path.relpath(percorso, QUI)} indicato in modelli_in_uso.txt (riga {nome})")
    # il .json deve stare accanto al modello con lo stesso nome (cosi' lo cercano i rilevatori)
    for m, j in (("occhi", "occhi_json"), ("stato", "stato_json")):
        if os.path.splitext(modelli[m])[0] != os.path.splitext(modelli[j])[0]:
            raise SystemExit(f"ERRORE: in modelli_in_uso.txt {j} deve avere lo stesso nome di {m} (.json invece di .onnx)")
    if os.path.dirname(modelli["pose_landmarker"]) != os.path.dirname(modelli["stato"]):
        raise SystemExit("ERRORE: pose_landmarker deve stare nella stessa cartella del modello stato")
    return modelli


def sha256(percorso):
    h = hashlib.sha256()
    with open(percorso, "rb") as f:
        for blocco in iter(lambda: f.read(1 << 20), b""):
            h.update(blocco)
    return h.hexdigest()


def parametri(percorso):
    """Numero di parametri addestrati, o None se non si puo' leggere."""
    try:
        if percorso.endswith(".zip"):                    # pilota stable-baselines3
            import torch
            with zipfile.ZipFile(percorso) as z:
                pesi = torch.load(z.open("policy.pth"), map_location="cpu", weights_only=True)
            return sum(v.numel() for v in pesi.values())
        if percorso.endswith(".onnx"):
            import onnx
            m = onnx.load(percorso, load_external_data=False)
            tot = 0
            for t in m.graph.initializer:
                n = 1
                for d in t.dims:
                    n *= d
                tot += n
            return tot
    except Exception:
        return None
    return None


def carta(nome, percorso, scrivi=print):
    """Stampa (e manda con scrivi) la carta d'identita' del modello; ritorna (sha, parametri)."""
    impronta, n = sha256(percorso), parametri(percorso)
    par = f"{n:,}".replace(",", ".") if n else ("n.d. (modello MediaPipe)" if percorso.endswith(".task") else "n.d.")
    print(f"  {nome:15s} {os.path.relpath(percorso, QUI)}  ({os.path.getsize(percorso) / 1e6:.1f} MB)", flush=True)
    print(f"  {'':15s} SHA-256 {impronta}", flush=True)
    print(f"  {'':15s} parametri addestrati: {par}", flush=True)
    return impronta, n


def carte(modelli):
    """Carta d'identita' di tutti i modelli; ritorna {nome: (sha, parametri)}."""
    print("=" * 72, flush=True)
    print(f"MODELLI IN USO (da {os.path.basename(FILE)})", flush=True)
    ris = {}
    for nome in ("pilota", "occhi", "stato", "pose_landmarker"):
        if nome in modelli:
            ris[nome] = carta(nome, modelli[nome])
    print("=" * 72, flush=True)
    return ris


if __name__ == "__main__":
    m = leggi()
    if len(sys.argv) > 1:
        print(m[sys.argv[1]])
    else:
        carte(m)
