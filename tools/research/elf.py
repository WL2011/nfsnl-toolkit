import sys,struct
from elftools.elf.elffile import ELFFile
from elftools.elf.relocation import RelocationSection
L="/Users/williamlin/Documents/Codex/NFS mod/NFSNL-9.7.0-port-test/research/libapp-9.7.so"
B=open(L,'rb').read()
E=ELFFile(open(L,'rb'))
segs=[(s['p_vaddr'],s['p_offset'],s['p_filesz']) for s in E.iter_segments() if s['p_type']=='PT_LOAD']
def off2va(o):
    for va,of,sz in segs:
        if of<=o<of+sz: return va+o-of
def va2off(v):
    for va,of,sz in segs:
        if va<=v<va+sz: return of+v-va
def cstr(o): return B[o:B.index(b'\0',o)].decode('latin1')
