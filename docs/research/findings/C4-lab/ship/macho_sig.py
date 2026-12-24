import struct, sys
# Prints whether a thin 64-bit Mach-O file has an LC_CODE_SIGNATURE load command (0x1d).
for p in sys.argv[1:]:
    b = open(p, 'rb').read()
    magic, cpu, sub, ftype, ncmds, size, flags, _ = struct.unpack_from('<IiiIIIII', b, 0)
    if magic != 0xfeedfacf: print(p, 'not thin 64-bit Mach-O', hex(magic)); continue
    off, found = 32, False
    for _ in range(ncmds):
        cmd, cmdsize = struct.unpack_from('<II', b, off)
        if cmd == 0x1d: found = True
        off += cmdsize
    print(p, 'cpu', hex(cpu), 'LC_CODE_SIGNATURE' if found else 'NO signature')
