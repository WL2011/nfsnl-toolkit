// NFSNL 9.6.0，输入为曲线映射后的车辆三围，而非零件点数或活动 PR 锁。
'use strict';
const NFSNLPR = (() => {
  const C={"AccelerationHPCurve":[[0.0,50.0],[0.10000000149011612,160.0],[0.20000000298023224,200.0],[0.30000001192092896,230.0],[0.4000000059604645,282.0],[0.5,380.0],[0.6000000238418579,485.0],[0.699999988079071,600.0],[0.800000011920929,700.0],[0.8999999761581421,800.0],[1.0,900.0]],"SpeedTopSpeedCurve":[[0.0,100],[0.10000000149011612,230],[0.20000000298023224,240],[0.30000001192092896,250],[0.4000000059604645,280],[0.5,310],[0.6000000238418579,330],[0.699999988079071,350],[0.800000011920929,400],[0.8999999761581421,500],[1.0,515],[1.100000023841858,550],[1.2000000476837158,585],[1.2999999523162842,620]],"AccelerationTargetTime":[[0.0,8.0],[0.10000000149011612,6.0],[0.20000000298023224,5.5],[0.30000001192092896,5.0],[0.4000000059604645,4.5],[0.5,4.0],[0.6000000238418579,3.5],[0.699999988079071,3.0],[0.800000011920929,2.5],[0.8999999761581421,2.0999999046325684],[1.0,1.7000000476837158],[1.100000023841858,1.399999976158142],[1.2000000476837158,1.100000023841858],[1.2999999523162842,0.8999999761581421]],"AccelerationTargetSpeed":100.0,"PRTimeDefaultDistance":3000.0,"PRTimeCurve":[[21.350000381469727,1400],[24.850000381469727,1200],[28.5,999],[35,800],[40,650],[45,500],[50,350],[57,200],[110,150]],"PRTimeNitroActivationThreshold":0.11999999731779099,"NitroPRGenerationRechargeBonus":1.100000023841858,"NitroRechargeTime":25.0,"NitroResetAmount":0.0,"NitroTopSpeedWeight":0.8500000238418579,"NitroAccelerationWeight":0.8500000238418579,"CarCardToConfigStatRemapping":[[0.0,0.0],[0.5,1.0],[1.0,2.0],[1.5,3.0],[2.5,4.0],[3.5,5.0],[4.5,6.0],[6.0,7.0],[7.5,8.0],[9.0,9.0],[11.0,10.0],[13.0,11.5],[15.0,13.0]],"CarDisplay_RedlineMin":8000.0,"CarDisplay_RedlineMax":8000.0,"CarDisplay_ShiftTimeMin":0.25,"CarDisplay_ShiftTimeMax":0.05000000074505806,"CarDisplay_FrontLateralGrip":[[0.0,2.0],[0.699999988079071,2.5]],"CarDisplay_RearLateralGrip":[[0.0,4.0],[0.699999988079071,4.0]],"CarDisplay_LateralGripFactor":[[0.0,0.15000000596046448],[0.699999988079071,0.05000000074505806]],"CarDisplay_LateralSteeringSpeed":[[0.0,15.0],[0.699999988079071,25.0]],"CarDisplay_LateralNitroSteeringSpeed":[[0.0,15.0],[0.699999988079071,25.0]],"CarDisplay_NitroCapacity":[[0.0,3.0],[0.699999988079071,5.0]],"CarDisplay_NitroTopSpeedBoost":[[0.0,75],[1.0,150],[1.2999999523162842,172.5]],"CarDisplay_NitroAccelerationBoost":[[0.0,1.75],[1.0,3.5],[1.2999999523162842,4.025000095367432]]}, known=new Set(["C_Bugatti_Tourbillon_LTS_1","C_Ford_Mustang_Gtd_LTS_1","C_Acura_NSX_Type_S_2022_LTS_1","C_Alfa_Romeo_8C_Competizione_LTS_1","C_Alfa_Romeo_Giulia_Quadrifoglio_LTS_1","C_Apollo_Intensa_Emozione_LTS_1","C_Aston_Martin_DB11_AMR_LTS_1","C_Aston_Martin_DB5_LTS_1","C_Aston_Martin_DBS_Superleggera_LTS_1","C_Aston_Martin_One77_LTS_1","C_Aston_Martin_V12_Vantage_2022_LTS_1","C_Aston_Martin_V12_Vantage_S_LTS_1","C_Aston_Martin_Valhalla_LTS_1","C_Aston_Martin_Valkyrie_LTS_1","C_Aston_Martin_Valour_2023_LTS_1","C_Aston_Martin_Vantage_2020_LTS_1","C_Aston_Martin_Vulcan_LTS_1","C_Audi_R8_Coupe_V10_GT_RWD_2023_LTS_1","C_Audi_R8_LMS_GT2_2020_LTS_1","C_Audi_RS6_Avant_GT_2024_LTS_1","C_Audi_S1_E_Tron_Quattro_LTS_1","C_Audi_TT_RS_Coupe_Iconic_Edition_LTS_1","C_BMW_CSL30_Hommage_R_LTS_1","C_BMW_M2_F87_LTS_1","C_BMW_M3_G80_LTS_1","C_BMW_M3_GTR_E46_LTS_1","C_BMW_M4_F82_1","C_BMW_M4_F82_Razor_LTS_1","C_BMW_M5_LTS_1","C_BMW_M8_Competition_F92_LTS_1","C_BMW_Z4_M40i_LTS_1","C_BMW_i4_M50_G26_LTS_1","C_BMW_i8_LTS_1","C_Beck_Kustoms_F132_LTS_1","C_Bentley_Continental_GT_LTS_1","C_Brabham_BT62_LTS_1","C_Bugatti_Bolide_LTS_1","C_Bugatti_Centodieci_LTS_1","C_Bugatti_Chiron_LTS_1","C_Bugatti_Chiron_Super_Sport_300_LTS_1","C_Bugatti_Divo_LTS_1","C_Bugatti_EB110_Super_Sport_LTS_1","C_Bugatti_La_Voiture_Noire_LTS_1","C_Bugatti_Veyron_Super_Sport_LTS_1","C_Buick_Regal_Grand_National_LTS_1","C_Cadillac_CT5_V_Blackwing_LTS_1","C_Chevrolet_Camaro_SS_1967_LTS_1","C_Chevrolet_Camaro_gen5_LTS_1","C_Chevrolet_Corvette_C8_LTS_1","C_Chevrolet_Corvette_C8_Z06_LTS_1","C_Chevrolet_Corvette_Stingray_427_C2_LTS_1","C_Chevrolet_Corvette_Z06_LTSLITE_1","C_Chevrolet_Corvette_Z06_LTS_1","C_DeLorean_Alpha5_LTS_1","C_DeLorean_DMC12_LTS_1","C_DeLorean_DMC12_TheHundreds_LTS_1","C_Dodge_Challenge_SRT8_1","C_Dodge_Challenger_Demon_LTS_1","C_Dodge_Charger_Hellcat_LTS_1","C_Dodge_Charger_RT_LTSTUT_1","C_Dodge_Charger_RT_LTS_1","C_Dodge_Viper_SRT10_ACRX_LTS_1","C_Ferrari_12_Cilindri_2025_LTS_1","C_Ferrari_250_GTO_LTS_1","C_Ferrari_296_GTB_LTS_1","C_Ferrari_488_Pista_LTS_1","C_Ferrari_812_SF_LTS_1","C_Ferrari_Berlinetta_F355_LTS_1","C_Ferrari_Enzo_LTS_1","C_Ferrari_F50_LTS_1","C_Ferrari_F8_Tributo_LTS_1","C_Ferrari_Fxxk_Evo_LTS_1","C_Ferrari_Roma_LTS_1","C_Ferrari_SF90_Stradale_LTS_1","C_Ferrari_Testarossa_LTS_1","C_Ford_Falcon_XB_LTS_1","C_Ford_Focus_RS_2016_LTS_1","C_Ford_GT_06_LTS2_1","C_Ford_GT_06_LTS_1","C_Ford_GT_2017_LTS_1","C_Ford_Model18_LTS_1","C_Ford_Mustang_1965_Hoonicorn_LTS_1","C_Ford_Mustang_Dark_Horse_2024_LTS_1","C_Ford_Mustang_MK1_LTS_1","C_Ford_Mustang_S550_1","C_Ford_Shelby_GT500_2020_LTS_1","C_Ford_Shelby_GT500_LTS_1","C_Ford_Shelby_GT500_LTS_SNOOP2_1","C_Ford_Shelby_GT500_Standard_LTS_1","C_Fordzilla_P1_LTS_1","C_HW_Gazella_GT_LTS_1","C_HW_Time_Attaxi_LTS_1","C_Hennessey_Exorcist_Camaro_LTS_1","C_Hennessey_Venom_F5_LTS_1","C_Hennessey_Venom_GT_LTS_1","C_Honda_CRX_SiR_LTS_1","C_Honda_Civic_TypeR_FK8_LTS_1","C_Honda_Civic_Type_R_2023_LTS_1","C_Honda_Integra_Type_R_LTS_1","C_Honda_Integra_Type_S_2024_LTS_1","C_Honda_NSX_NA1_LTS_1","C_Honda_NSX_NC1_LTS_1","C_Honda_S2000_LTS_1","C_Infiniti_Q60_Red_Sport_400_LTS_1","C_Jaguar_CX75_LTS_1","C_Jaguar_E_Type_Lightweight_LTS_1","C_Jaguar_F_Type_LTSLITE_1","C_Jaguar_F_Type_LTS_1","C_Jaguar_XE_SV_LTS_1","C_Jaguar_XJ220_LTS_1","C_Jaguar_XKRS_GT_LTS_1","C_KTM_X_BOW_GT_XR_LTS_1","C_Koenigsegg_Agera_RS_LTS_1","C_Koenigsegg_CC850_LTS_1","C_Koenigsegg_Gemera_LTS_1","C_Koenigsegg_Jesko_Absolut_LTS_1","C_Koenigsegg_Jesko_LTS_1","C_Koenigsegg_One_LTS_1","C_Koenigsegg_Regera_LTS_1","C_Lamborghini_Aventador_SV_LTS_1","C_Lamborghini_Centenario_LTS_1","C_Lamborghini_Countach_LP5000_Quattrovalvole_LTS_1","C_Lamborghini_Countach_LPI8004_LTS_1","C_Lamborghini_Diablo_SV_LTS_1","C_Lamborghini_Essenza_SCV12_LTS_1","C_Lamborghini_Huracan_Evo_LTS_1","C_Lamborghini_Huracan_LTS2_1","C_Lamborghini_Huracan_LTS_1","C_Lamborghini_Miura_P400SV_LTS_1","C_Lamborghini_Murcielago_LTS_1","C_Lamborghini_Reventon_LTS_1","C_Lamborghini_Sesto_Elemento_LTS_1","C_Lamborghini_Sian_FKP37_LTS_1","C_Lamborghini_Urus_LTS_1","C_Lamborghini_Veneno_LTS_1","C_Land_Rover_Defender_110_2015_LTS_1","C_Land_Rover_Range_Rover_Sport_SVR_Z2H_LTS_1","C_Lotus_Emeya_LTS_1","C_Lotus_Emira_LTS_1","C_Lotus_Esprit_V8_LTS_1","C_Lotus_Evija_LTS_1","C_Lotus_Evora_GT430_LTS_1","C_Lotus_Exige_380_LTS_1","C_Lotus_Exige_S_LTS_1","C_Maserati_GranTurismo_MC_Stradale_LTS_1","C_Mazda_Furai_2008_LTS_1","C_Mazda_MX5_ND_SH_LTS_1","C_Mazda_RX7_FD_1","C_McLaren_600lt_LTS_1","C_McLaren_720S_LTS_1","C_McLaren_765LT_LTS_1","C_McLaren_Artura_LTS_1","C_McLaren_F1_LTS_1","C_McLaren_GT_LTS_1","C_McLaren_MP4_12C_LTS_1","C_McLaren_P1_GTR_LTS_1","C_McLaren_P1_LTS_1","C_McLaren_Senna_LTS_1","C_McLaren_Solus_GT_LTS_1","C_McLaren_Speedtail_LTS_1","C_Mercedes_AMG_A_45_S_LTS_1","C_Mercedes_AMG_C63S_LTSLITE_1","C_Mercedes_AMG_C63S_LTS_1","C_Mercedes_AMG_GT_Black_Series_2021_LTS_1","C_Mercedes_AMG_SLK55_LTS_1","C_Mercedes_Benz_190E_Evolution_II_LTS_1","C_Mercedes_Benz_190E_Evolution_II_Unbound_LTS_1","C_Mercedes_Benz_EQS_580_LTS_1","C_Mercedes_Benz_SLS_AMG_Black_LTS_1","C_Mercedes_SLR_McLaren_722_LTS_1","C_Mercury_Cougar_1967_LTS_1","C_Mitsubishi_3000GT_VR4_LTS_1","C_Mitsubishi_Eclipse_GSX_LTS_1","C_Mitsubishi_Evolution_X_LTS_1","C_Mitsubishi_Lancer_EvoVI_1","C_Mitsubishi_Lancer_EvoVI_LTS_1","C_Mitsubishi_Pajero_Evolution_1997_LTS_1","C_Nissan_180sx_LTS2_1","C_Nissan_180sx_LTS_1","C_Nissan_370Z_LTS_1","C_Nissan_Fairlady_240ZG_Aoki_LTS_1","C_Nissan_R390_GT1_LTS_1","C_Nissan_Silvia_S15_1","C_Nissan_Silvia_S15_LTS_1","C_Nissan_Skyline_2000GTR_LTS_1","C_Nissan_Skyline_R34_LTS_1","C_Nissan_Z_2027_LTS_1","C_Nissan_Z_Performance_LTS_1","C_Pagani_Huayra_BC_LTS_1","C_Pagani_Huayra_R_LTS_1","C_Pagani_Utopia_LTS_1","C_Pagani_Zonda_Cinque_LTS_1","C_Pininfarina_Battista_Anniversario_2022_LTS_1","C_Polestar_1_Customhero_LTS_1","C_Pontiac_Firebird_1977_LTS_1","C_Porsche_718_Cayman_GT4_LTS_1","C_Porsche_911_993_1","C_Porsche_911_Carrera_RSR_1973_LTS_1","C_Porsche_911_GT2_RS_LTS_1","C_Porsche_911_GT3_2021_LTS_1","C_Porsche_911_Turbo_S_LTS_1","C_Porsche_911_gt3_991_LTS_1","C_Porsche_918_Spyder_LTS_1","C_Porsche_Carrera_GT_LTS_1","C_Porsche_Cayenne_Turbo_GT_LTS_1","C_Porsche_Cayman_Baron_LTS_1","C_Porsche_Mission_R_2023_LTS_1","C_Porsche_Panamera_Turbo_2017_LTS_1","C_Porsche_Taycan_Turbo_GT_Weissach_Package_LTS_1","C_Porsche_Taycan_Turbo_S_LTS_1","C_Raesr_Tachyon_Speed_LTS_1","C_Renault_Sport_RS01_LTS_1","C_Rimac_Nevera_LTS_1","C_Shelby_Daytona_LTS_1","C_Toyota_86_1","C_Toyota_AE86_LTSTUT_1","C_Toyota_AE86_LTS_1","C_Tushek_Aeon_E_LTS_1","C_Tushek_Aeon_R_LTS_1","C_Tushek_TS_900_Racer_Pro_LTS_1","C_VW_Beetle_1963_SH_LTS_1","C_VW_Golf_GTI_1","C_Volkswagen_Scirocco_R_LTS_1","C_Zenvo_Aurora_Tur_2026_LTS_1","C_Zenvo_TSR_GT_LTS_1"]);
  const F=Math.fround, dt=F(.031), coeff=F(.27778), G=[2.6,1.975,1.391,1,.85,.719].map(F);
  const sub=(a,b)=>F(a-b), add=(a,b)=>F(a+b), mul=(a,b)=>F(a*b), div=(a,b)=>F(a/b);
  const ma=(a,b,c)=>F(a*b+c);
  function curve(nodes,x) {
    let i=0;while(i<nodes.length-1 && x>nodes[i][0])++i;
    const [hi,b]=nodes[i],[lo,a]=nodes[Math.max(0,i-1)];
    if(hi===lo)return b;
    return ma(sub(b,a),Math.max(0,Math.min(1,div(sub(x,lo),sub(hi,lo)))),a);
  }
  class PREvidenceError extends Error {constructor(code,msg){super(msg);this.name='PREvidenceError';this.code=code;}}
  function inputs(card,st) {
    if(typeof card!=='string'||!card.trim())throw new PREvidenceError('E_CAR_CARD','需要车卡 ID');
    if(!known.has(card))throw new PREvidenceError('E_UNKNOWN_CARD','此版本赛事索引中没有车卡：'+card);
    if(!Array.isArray(st)||st.length!==3||![0,1,2].every(i=>Number.isFinite(st[i])&&st[i]>0&&Number.isFinite(F(st[i]))))
      throw new PREvidenceError('E_STATS','需要有效的最终极速、加速、氮气；不是零件点数');
  }
  function stat(x) {return curve(C.CarCardToConfigStatRemapping,mul(F(x),F(.001)));}
  function mix(x,n,w) {const a=mul(n,F(.1));return ma(w,ma(x,F(.1),-a),a);}
  function specs(st) {
    const [s,a,n]=st.map(stat);
    const ni=mul(n,F(.1)),sp=mix(s,n,C.NitroTopSpeedWeight),ac=mix(a,n,C.NitroAccelerationWeight);
    const top=curve(C.SpeedTopSpeedCurve,sp),tgt=curve(C.AccelerationTargetTime,ac);
    const rpm=ma(sub(C.CarDisplay_RedlineMax,C.CarDisplay_RedlineMin),sp,C.CarDisplay_RedlineMin);
    const finalDrive=div(mul(rpm,F(2*Math.PI)),mul(mul(top,F(16.6668)),G[G.length-1]));
    const limits=G.map(g=>div(mul(rpm,F(2*Math.PI)),mul(g,mul(60,finalDrive))));
    const cap=curve(C.CarDisplay_NitroCapacity,ni),boost=curve(C.CarDisplay_NitroTopSpeedBoost,ni);
    const rate=div(F(Math.log(sub(1,div(Math.min(sub(top,F(.001)),C.AccelerationTargetSpeed),top)))),-tgt);
    return {top, limits, cap, boost, accBoost:curve(C.CarDisplay_NitroAccelerationBoost,ni),rate,
      shift:ma(mul(ac,ac),sub(C.CarDisplay_ShiftTimeMax,C.CarDisplay_ShiftTimeMin),C.CarDisplay_ShiftTimeMin),
      fill:div(mul(cap,C.NitroPRGenerationRechargeBonus),C.NitroRechargeTime),on:mul(cap,C.PRTimeNitroActivationThreshold)};
  }
  function prTimeOf(card,st) {
    inputs(card,st);
    const p=specs(st), distance=C.PRTimeDefaultDistance;
    const max0=mul(p.top,coeff),max1=mul(add(p.top,p.boost),coeff),gain0=mul(p.rate,max0),gain1=mul(p.rate,max1);
    let t=0,d=0,v=0,gear=0,shifting=false,shiftEnd=0,nitro=false,fuel=C.NitroResetAmount,grid=0;
    for(let steps=0;steps<100000 && d!==distance;++steps) {
      let h;
      if(t<grid)h=sub(grid,t);else{h=dt; grid=add(grid,dt);}
      // 先检测事件；如跨越阈值，按较短时间从原状态再算一次。
      // 这一小步仅推进至第一个事件，余量由外层网格处理。
      let actions=[],ok=false;
      for(let retry=0;retry<30;++retry){
        let nf=fuel, ev=0,cut=h;
        if(!nitro&&!shifting){nf=ma(p.fill,h,fuel);if(nf>p.on){ev=3;cut=div(sub(p.on,fuel),p.fill);}}
        else if(nitro){nf=sub(fuel,h);if(nf<0){ev=4;cut=fuel;}}
        const nt=add(t,h);
        if(!ev&&shifting&&nt>shiftEnd){ev=2;cut=sub(shiftEnd,t);}
        let v1=v,d1=d;
        if(!ev){
          const vmax=nitro?max1:max0, gain=nitro?gain1:gain0;
          const linear=F(gain-div(Math.min(v,sub(vmax,F(.001))),vmax)*gain);
          const accel=shifting?0:add(linear,nitro?p.accBoost:0);
          const dv=mul(accel,h);v1=add(v,dv);
          if(v1>p.limits[gear]){
            if(gear+1<G.length){ev=1;cut=div(mul(sub(p.limits[gear],v),h),dv);}
            else v1=p.limits[gear];
          }
          if(!ev){
            const dd=mul(v1,h);d1=add(d,dd);
            if(d1>distance){ev=5;cut=d1===d?0:mul(div(sub(Math.max(distance,d),d),dd),h);}
          }
        }
        if(ev){actions.push(ev);h=cut;continue;}
        // 状态更新函数在重算后处理换挡和氮气开关。
        t=nt;d=d1;v=v1;fuel=nf;
        if(actions.length){
          const e=actions[actions.length-1];
          if(e===1){shifting=true;shiftEnd=add(t,p.shift);++gear;nitro=false;}
          if(e===2)shifting=false;
          if(e===3)nitro=true;
          if(e===4)nitro=false;
        }
        ok=true;break;
      }
      if(!ok)throw new PREvidenceError('E_SIM_EVENT','模拟事件未收敛');
    }
    if(d!==distance)throw new PREvidenceError('E_SIM_DISTANCE','未达到默认模拟距离');
    return t;
  }
  function displayPRFromTime(t){
    if(!Number.isFinite(t)||t<=0)throw new PREvidenceError('E_TIME_DOMAIN','时间必须是有限正秒数');
    const p=curve(C.PRTimeCurve,F(t));return Math.trunc(add(p,p>=0?.5:-.5));
  }
  function prOf(card,stats){return displayPRFromTime(prTimeOf(card,stats));}
  function referencePRFromTime(t){
    const nodes=C.PRTimeCurve;
    if(!Number.isFinite(t)||t<nodes[0][0]||t>nodes.at(-1)[0])throw new PREvidenceError('E_TIME_DOMAIN','关卡时间越界');
    for(let i=1;i<nodes.length;i++){const [a,b]=nodes[i-1],[c,d]=nodes[i];if(t<=c)return Math.floor(.5+b+(d-b)*(t-a)/(c-a));}
  }
  return Object.freeze({prOf,prTimeOf,displayPRFromTime,referencePRFromTime,PREvidenceError});
})();
if(typeof module==='object'&&module.exports)module.exports=NFSNLPR;
