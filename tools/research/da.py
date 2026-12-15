import sys;sys.path.insert(0,'rev')
from elf import *
import capstone
md=capstone.Cs(capstone.CS_ARCH_ARM64,capstone.CS_MODE_ARM)
def dis(va,n=40,back=0):
    va-=back*4;o=va2off(va)
    for ins in md.disasm(B[o:o+n*4],va):
        extra=''
        if ins.mnemonic=='add' and '#' in ins.op_str:
            pass
        print(hex(ins.address),ins.mnemonic,ins.op_str)
if __name__=='__main__':
    dis(int(sys.argv[1],16),int(sys.argv[2]),int(sys.argv[3]) if len(sys.argv)>3 else 0)
