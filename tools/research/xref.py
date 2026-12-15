import sys;sys.path.insert(0,'rev')
from elf import *
import numpy as np
t=E.get_section_by_name('.text'); T0=t['sh_addr']; TO=t['sh_offset']; N=t['sh_size']//4
W=np.frombuffer(B,dtype='<u4',count=N,offset=TO).astype(np.int64)
pc=T0+np.arange(N,dtype=np.int64)*4
isadrp=(W&0x9F000000)==0x90000000
immlo=(W>>29)&3; immhi=(W>>5)&0x7FFFF
imm=((immhi<<2)|immlo); imm=np.where(imm&(1<<20),imm-(1<<21),imm)
page=(pc&~0xFFF)+(imm<<12)
rd=W&31
def xrefs(target):
    """code addresses of ADRP x / ADD x,x,#lo (or LDR) pairs that form target"""
    pg=target&~0xFFF; lo=target&0xFFF
    idx=np.nonzero(isadrp&(page==pg))[0]
    out=[]
    for i in idx:
        r=int(rd[i])
        for j in range(i+1,min(i+12,N)):
            w=int(W[j])
            if (w&0xFFC00000)==0x91000000 and ((w>>5)&31)==r and ((w>>10)&0xFFF)==lo: out.append(int(pc[j])); break
    return out
