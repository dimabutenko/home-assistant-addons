# SMBv1 Share

A small Samba server that shares `/media/hikvision` over the old SMB1 (NT1) protocol, for devices that cannot use
anything newer, such as some IP cameras and recorders (Hikvision).

> **Security warning:** SMB1 is obsolete and insecure, and this share can be written to **without a password**.
> Use it only inside a trusted network and never expose its ports to the internet.
