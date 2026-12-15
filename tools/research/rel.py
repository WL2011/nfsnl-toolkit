import sys;sys.path.insert(0,'rev')
from elf import *
import struct
rs=E.get_section_by_name('.rela.dyn')
data=B[rs['sh_offset']:rs['sh_offset']+rs['sh_size']]
R={}  # where -> addend (relative relocs)
for i in range(0,len(data),24):
    o,info,a=struct.unpack_from('<QQq',data,i)
    if info&0xffffffff==1027: R[o]=a
