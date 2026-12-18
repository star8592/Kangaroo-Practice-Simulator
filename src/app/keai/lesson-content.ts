// Original K-A01 teacher-led learning sequence. Time budgets include conversation and movement.
export type LessonGame = { gameId: "count" | "collect" | "path" | "detect" | "frames" | "rhythm"; title: string; goal: string; rangeMax: number; materialId?: "apple" | "duck" | "flower" | "star" | "strawberry" | "orange" | "banana" | "pear" | "grape" | "toy" | "block" | "shell"; arrangement?: "row" | "cluster" | "scattered" | "circle" | "vertical"; frameMode?: "build" | "hidden"; direction?: "forward" | "backward" };
export type ClassroomLesson = {
  id: string; title: string; icon: string; unit: string; objective: string; materials: string; readiness: string;
  warmup: string; concrete: string; game1: LessonGame; bridge: string; game2: LessonGame;
  review: string; observe: string; homework: [string,string,string]; homeGame: LessonGame;
};
export const LESSONS: ClassroomLesson[] = [
{
 id:"01", title:"苹果森林 · 数量的秘密", icon:"🍎",unit:"KA01-U00/U01",objective:"1–3 一一对应；最后一个数词代表总量。",materials:"3个苹果或积木、两个小盘、1–3数字卡、纸和粗笔。",
 readiness:"起点课。若3个尚不稳，从1–2开始实物操作。",
 warmup:"把1、2、3张苹果卡依次藏在手后，让孩子找出来。师：‘一个苹果在哪里？两个呢？’ 不纠正速度，观察是否能自然点数。",
 concrete:"摆1、2、3个物品各一轮。每点一个就移到另一个盘子；数完把手停下，问‘一共有几个？’。将3个物品拉开、聚拢、排成三角形再数。若漏数就演示一次，随后换材料独立试。",
 game1:{gameId:"count",title:"苹果森林巡查",goal:"每个苹果只数一次，最后说出一共有几个。",rangeMax:3,materialId:"apple",arrangement:"row"},
 bridge:"把刚才的数量画成圆点，再从数字卡中选择1、2、3。身体活动：老师拍2下，孩子放2个积木；再交换角色。不要求写数字。",
 game2:{gameId:"count",title:"森林小动物迁移",goal:"换一种小动物和摆法，再数一数。",rangeMax:3,materialId:"duck",arrangement:"scattered"},
 review:"请孩子自己摆3个东西，数完告诉老师一共有几，再换成2个。说出‘最后数到几，就是一共有几个’（允许用动作解释）。",
 observe:"漏数、重复数、总量问题是否重新从1数；换材料后有无独立完成。只记观察，不因一轮正确判掌握。",
 homework:["早上：数1–3个早餐水果，每个碰一次，最后问总量。","下午：用2或3块不同颜色积木，换一个摆法数一遍。","晚上：给2–3个家人各放一把勺子，说总量。第2天换纽扣或玩具复测。"],
 homeGame:{gameId:"count",title:"贝壳回家",goal:"每个贝壳点一次，数完说总量。",rangeMax:3,materialId:"shell",arrangement:"circle"}
},
{
 id:"02",title:"森林野餐 · 按数取物",icon:"🧺",unit:"KA01-U01/U02",objective:"听到或看到1–3，取出一样多；理解取多了和少了。",materials:"水果玩具、3只碗、1–3数字卡、纸点阵。",
 readiness:"若点数不稳定，先做第1课的移物动作，再开展订单。",
 warmup:"用1–3个小玩具回顾点数。老师说‘拿两个’，先让孩子独立取，再数一遍验证。",
 concrete:"老师先扮顾客，给出数字卡2；孩子从大堆里取2个放盘子。轮换1、3，故意给一个多的盘子，让孩子判断并拿回。然后孩子当顾客发订单，老师偶尔取错，孩子纠正。",
 game1:{gameId:"collect",title:"莓果订单",goal:"按数量完成小订单",rangeMax:3,materialId:"strawberry",arrangement:"row"},
 bridge:"把做好的订单摆成圆点图，再配数字卡；用手指表示同样数量。口头说‘2个就是数字2’，换卡后重做。",
 game2:{gameId:"collect",title:"苹果换货站",goal:"看数字拿出相应数量，再验证。",rangeMax:3,materialId:"apple",arrangement:"scattered"},
 review:"给数字3，不再帮孩子报数，观察能否自己选3件物品；换成1或2。问‘怎样知道没多没少？’",
 observe:"区分看数字是否认出、是否会取出恰好数量、是否自行纠错；记录首答、提示及换材料表现。",
 homework:["早上：让孩子按数字卡取1–3个水果，取好后自己点数验证。","下午：当购物顾客，孩子发2或3的订单，阿姨故意取多一个让她纠正。","晚上：按人数摆同样多的杯子。第2/3天改用积木或袜子。"],
 homeGame:{gameId:"collect",title:"玩具小超市",goal:"按数字完成水果订单。",rangeMax:3,materialId:"toy",arrangement:"cluster"}
},
{
 id:"03",title:"兔兔餐厅 · 一一配对",icon:"🐰",unit:"KA01-U01/U02",objective:"给每个对象一份；用一一对应理解多、少、一样多。",materials:"1–3个玩偶、餐盘、胡萝卜卡、杯勺各3、数字卡。",
 readiness:"保持1–3；不使用大小或物品面积替代数量判断。",
 warmup:"给2只小兔各一个盘，观察有没有漏掉或重复摆放。再换3只，请孩子自己设计摆法。",
 concrete:"三组餐桌：2兔2盘、3兔2盘、1兔3盘。逐只配对，问‘谁没有？有没有多出来的盘？’。用同样大小物品做比较，再把少的一组拉开，确认位置不改变数量。让孩子补一份或拿走多余的一份。",
 game1:{gameId:"collect",title:"兔兔订餐",goal:"数清兔子需要几份食物。",rangeMax:3,materialId:"strawberry"},
 bridge:"在纸上画兔子与盘，连线一一配对。用‘一样多、多一个、少一个’描述三种结果，不写大于号小于号。",
 game2:{gameId:"frames",title:"每格一份餐",goal:"把数量放进格子里",rangeMax:3,frameMode:"build",materialId:"block"},
 review:"请孩子给3个玩偶摆餐具，再故意撤走一份，问如何让两边一样多。换成杯勺复测。",
 observe:"观察是否能识别未配对对象、是否把距离长误判为更多、是否会通过增减一份完成等量。",
 homework:["早上：每个家人配1把勺，摆好后问有没有多出来或遗漏的。","下午：2或3个玩具分别配一个积木，故意少一块让孩子补。","晚上：两排小物品连线比较，不提示答案。第3天换水果和盘。"],
 homeGame:{gameId:"frames",title:"餐厅格子",goal:"每个格子放一个积木，完成订单。",rangeMax:3,frameMode:"build",materialId:"shell"}
},
{
 id:"04",title:"萤火虫花园 · 数量和摆法",icon:"✨",unit:"KA01-U01/U04",objective:"同一数量可用不同摆法和图像表示，初识五格阵。",materials:"画好五格的纸、3颗纽扣、3张数字卡、3块积木。",
 readiness:"先做1–3；不要求快速认量或计算隐藏部分。",
 warmup:"将两个灯点在一排，再将两个灯分开放。问数量有没有变，请孩子验证。",
 concrete:"让孩子把1、2、3颗纽扣放进五格纸，每格一颗；先靠左摆，再散开摆。取出3颗重新摆成三角形、竖排、圆圈。将数量和数字卡对应，老师只描述动作。",
 game1:{gameId:"frames",title:"点亮五格灯",goal:"把数量放进格子里",rangeMax:3,frameMode:"build",materialId:"star"},
 bridge:"画出1、2、3个点，换位置但不增加或减少。让孩子自己创造一种3点排列，让老师猜并点数验证。",
 game2:{gameId:"count",title:"萤火虫飞散了",goal:"换了位置，还是一样多吗？",rangeMax:3,materialId:"star",arrangement:"scattered"},
 review:"让孩子把3块积木摆两种不同形状，各配数字3。再从2个起试；不将直接猜对当作掌握。",
 observe:"能否在改变位置后保持数量判断；格阵是否出现一格放多物、漏格；理解数字表示总量。",
 homework:["早上：摆3颗纽扣成一排与三角形，问有没有变。","下午：画五格，每格最多放一个物品，照数字卡摆。","晚上：画2或3个点，请孩子配数字。第2/3天换材料。"],
 homeGame:{gameId:"frames",title:"贝壳灯格",goal:"按数填格，再数一遍。",rangeMax:3,frameMode:"build",materialId:"shell"}
},
{
 id:"05",title:"数字小火车 · 从中间接数",icon:"🚂",unit:"KA01-U03",objective:"从1或2接着向前数到3；理解下一个数。",materials:"地面数字卡1–3，若稳定可观察4；玩具车、积木。",
 readiness:"数感主线先稳固；顺数优先，倒数暂不练。",
 warmup:"把1–3卡铺在地上，老师说数字孩子踩对应卡；从2开始读到3，不要求重新从1背。",
 concrete:"让车停在1、2不同站点。向下一站移动一个格，说到达数字；交替老师发指令和孩子发指令。将三卡换成小人站位后重复。若3稳定，可观察从3到4，不作为本课要求。",
 game1:{gameId:"path",title:"小火车顺数",goal:"从熟悉的数字开始，向前走一步。",rangeMax:3,direction:"forward"},
 bridge:"老师说1，孩子接2；老师说2，孩子接3。画3个停车位，给车安排‘下一站’；把数字卡打乱再排好。",
 game2:{gameId:"detect",title:"寻找缺失车站",goal:"找出藏起来的数字",rangeMax:3},
 review:"车从2出发走一格，问到哪，再换起点。让孩子用实物或卡片说明，不让成人提前报答案。",
 observe:"是否必须从1开始、是否混淆前后、是否知道相邻数字；数字侦探答对后请解释。",
 homework:["早上：铺1–3卡，孩子从2走到3；再从1起步，不提前报数。","下午：用玩具车换成三个停车位，分起点接数。","晚上：轮流读相邻数字，遮住中间2找回。第2天换卡片。"],
 homeGame:{gameId:"path",title:"小兔子接数",goal:"从熟悉的数字开始，向前走一步。",rangeMax:3,direction:"forward"}
},
{
 id:"06",title:"星星音乐会 · 听觉数感",icon:"🥁",unit:"KA01-U01/U02/U03",objective:"把1–3次声音、动作、实物和数字对应。",materials:"小鼓或桌面、3个积木、数字卡、纸星星。",
 readiness:"不抢答，不以反应速度为目标；声音太刺激时改为轻拍。",
 warmup:"老师拍1、2、3下，孩子模仿。第一轮放慢且均匀，第二轮换成轻拍桌面。",
 concrete:"每听一下鼓声移动一块积木；声音停止后说有几块。把节奏从均匀改为有短暂间隔，观察是否能数清。孩子自己当指挥，让老师按声取物并检查。",
 game1:{gameId:"rhythm",title:"小鼓手辨音",goal:"听一听，有几下？",rangeMax:3},
 bridge:"拍手2下画2个点、拍3下画3个点。连接同样多的数字卡；站起来做相同次数的跳跃或踏步。",
 game2:{gameId:"collect",title:"音乐会星星票",goal:"拿出与数量相同的东西。",rangeMax:3,materialId:"star"},
 review:"闭眼听2下再拿2块积木，换成3下。可再听，不催促。请孩子解释是如何知道数量的。",
 observe:"是否听觉漏数、重复拍、把长短混成数量；记录重听、取物准确和独立程度。",
 homework:["早上：拍1–3下，请孩子拍相同次数；不急着报答案。","下午：每听一下移动一块积木，说总量；换一种声响再试。","晚上：孩子当指挥，阿姨按拍手拿物；第3天换成轻敲杯子。"],
 homeGame:{gameId:"rhythm",title:"家庭小乐队",goal:"听一听，有几下？",rangeMax:3}
},
{
 id:"07",title:"秘密宝石洞 · 部分与整体",icon:"💎",unit:"KA01-U04",objective:"在1–3已稳定后，初步理解3可拆为1和2，整体保持不变。",materials:"3颗宝石或积木、两个盒子、不透明小杯、五格纸。",
 readiness:"前置：1–3数量、取物、不同摆法稳定；否则先复习04课。不是正式加减计算课。",
 warmup:"让孩子先摆3块积木，分到两只盘里。先不盖，点数确认仍共3块，再请孩子交换两盘的位置。",
 concrete:"显示3块，再盖住1块问‘藏了几个？’ 揭开验证；换盖2块。将3块分1和2、2和1；说‘合在一起是3’，用动作说明。允许逐个点数，不要求脱离实物心算。",
 game1:{gameId:"frames",title:"宝石藏起来了",goal:"先看总量，再猜藏起来了几个。",rangeMax:3,frameMode:"hidden",materialId:"shell"},
 bridge:"用两种颜色的圆点画出3的两种分法；把2个放一起，再加入1个，数总量。不使用限时口算；若理解，老师口头示范“2和1合成3”。",
 game2:{gameId:"frames",title:"宝石重新组合",goal:"把数量放进格子里",rangeMax:3,frameMode:"build",materialId:"block"},
 review:"还原3块宝石，请孩子自己藏1块，让老师猜，然后揭开验证；换成2块做同样活动。",
 observe:"区分猜测与解释，记录是否需要看到全部、提示后推断、换材料是否成功；不因一次正确升级。",
 homework:["早上：3块积木分进两碗，让孩子合起来验证。","下午：先展示3件物品，再盖住1件，揭开核对。","晚上：孩子自己藏，阿姨猜；隔日换材料，若不稳就只做实物。"],
 homeGame:{gameId:"frames",title:"藏起来的小星星",goal:"看总量，找隐藏部分。",rangeMax:3,frameMode:"hidden",materialId:"star"}
},
{
 id:"08",title:"探险家复测 · 换场景再认识",icon:"🏝️",unit:"KA01-U00/U01/U02/U03",objective:"用陌生材料与摆法复测点数、取物、数序，形成下一课依据。",materials:"贝壳、纽扣、积木、数字卡、两个盘子；不要使用前一课相同布置。",
 readiness:"阶段复习；可在前面课程后2～3天进行，不按照题量自动进入1–5。",
 warmup:"让孩子自选一种材料；不示范，直接观察1–3点数及最后总量的回答。",
 concrete:"布置三个生活任务：为两个娃娃配两个杯子；按数字3拿纽扣；把三颗贝壳从一排改为散放。观察哪项需要提示，允许休息，逐项记独立/辅助/未测。",
 game1:{gameId:"count",title:"海滩陌生材料巡查",goal:"数清贝壳，再说一共有几个。",rangeMax:3,materialId:"shell",arrangement:"vertical"},
 bridge:"请孩子用卡片、圆点、实物分别表示2或3，再从2接着数。教师只给标准指令，不透露答案；最后让孩子说出自己最喜欢的方法。",
 game2:{gameId:"collect",title:"宝藏小订单复测",goal:"按数量完成小订单",rangeMax:3,materialId:"toy",arrangement:"circle"},
 review:"回顾哪些是独立完成、哪些仍需帮助；按不同日期、材料、排列和2/3日延迟复测决定下一步。未稳定就重复针对性课，不自动升级。",
 observe:"综合一一对应、总量、数字映射、接数证据；将课堂观察与网页游戏记录区分；未完成不计掌握。",
 homework:["早上：随机取1–3件新材料，不提前提示，观察孩子自行点数。","下午：用同数量不同排列，请孩子核对；若困难，先示范再换题。","晚上：选择喜欢的数学游戏；第2/3天换材料复测并告诉老师。"],
 homeGame:{gameId:"detect",title:"数字侦探回忆",goal:"找出藏起来的数字",rangeMax:3}
}
];
export const LESSON_MINUTES = [5,10,8,7,8,7] as const;
export const LESSON_PHASES = ["故事热身","实物教学","互动游戏一","图像与数字 / 身体活动","互动游戏二","回顾与观察"] as const;
export function lessonSessionLabel(sessionId?: string) {
  const m = /^kl(\d{2})-([abh])-/u.exec(sessionId || "");
  const lesson = m && LESSONS.find(item=>item.id===m[1]);
  return lesson && m ? "第"+Number(lesson.id)+"课 · "+ ({a:"游戏一",b:"游戏二",h:"课后游戏"} as Record<string,string>)[m[2]] : "";
}
