# uav-mesh-lab

Esperimenti open source su **reti mesh Wi-Fi tra piccoli droni** (UAV).
Un banco di prova per studiare come più droni possono restare collegati tra loro
in volo e scambiarsi dati, sia in simulazione sia su hardware reale.

> Progetto sperimentale, in fase iniziale. Usare solo in simulazione o in aree
> autorizzate, nel rispetto delle norme locali sul volo e sulle radiofrequenze.

## Cosa c'è (o ci sarà)

| Cartella      | Contenuto |
|---------------|-----------|
| `firmware/`   | Configurazioni e parametri per il pilota automatico PX4 |
| `companion/`  | Software per il computer di bordo (MAVSDK) |
| `sim/`        | Mondi e script di simulazione (PX4 SITL + Gazebo) |
| `app/`        | Piccola app di monitoraggio |
| `hardware/`   | Note su schede e telaio |
| `docs/`       | Documentazione tecnica |
| `tools/`      | Script di supporto |

## Principi

- Logica **deterministica a regole**: comportamento prevedibile e verificabile.
- Solo componenti open source con licenze permissive.
- Prima la simulazione, poi l'hardware.

## Stack

- [PX4 Autopilot](https://px4.io) (BSD-3-Clause)
- [MAVSDK](https://mavsdk.mavlink.io) (BSD-3-Clause)
- [Gazebo](https://gazebosim.org) (Apache-2.0)
- Reti mesh Wi-Fi standard (802.11s / batman-adv su OpenWrt)

## Per iniziare

Le istruzioni per avviare la simulazione arriveranno in `docs/`.

## Licenza

[Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0).
