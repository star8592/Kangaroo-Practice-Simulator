export type OfficialStatus = "white" | "gray" | "black";
export type TrainingCategory = "academic" | "technology" | "arts" | "sports" | "unknown";

export type OfficialListSource = {
  id: string;
  districtCode: string;
  districtLabel: string;
  title: string;
  authority: string;
  sourceDate: string;
  publishedAt: string;
  url: string;
  totals?: { white: number; gray: number; black: number };
  note: string;
  scopeType?: "district" | "development_zone";
};

export type InstitutionRecord = {
  id: string;
  entityName: string;
  districtCode: string;
  sourceId: string;
  address: string;
  rawCategory: string;
  category: TrainingCategory;
  officialStatus: OfficialStatus;
  officialRemark?: string;
  brandHint?: string;
  locationPrecision: "district" | "exact";
  originalSerial?: number;
  scopeType?: "district" | "development_zone";
};

export const OFFICIAL_LIST_SOURCES: OfficialListSource[] = [
  {
    id: "whkfq-2026-q3",
    districtCode: "zone-whkfq",
    districtLabel: "武汉经开区（独立管理区）",
    scopeType: "development_zone",
    title: "武汉经开区2026年校外培训机构“白、灰、黑”名单公示（第三季度）",
    authority: "武汉经开区教育局",
    sourceDate: "2026-09-21",
    publishedAt: "2026-09-22",
    url: "https://www.whkfq.gov.cn/xxgk/fdzdgk/tzgg/202609/t20260922_2852383.html",
    totals: { white: 72, gray: 10, black: 2 },
    note: "官方公告明确公布白、灰、黑名单总数；首期仅结构化录入部分代表性条目，不能把录入样本数当作名单总量。"
  },
  {
    id: "dxh-2026-09-24",
    districtCode: "420112",
    districtLabel: "东西湖区",
    title: "东西湖区校外培训机构“白、灰、黑”名单（2026.9.24）",
    authority: "武汉市东西湖区教育局",
    sourceDate: "2026-09-24",
    publishedAt: "2026-10-13",
    url: "https://www.dxh.gov.cn/ZWGK/QZFXXGKML/GGFWXX_devsavepath/JY_devsavepath/jyxx/202610/t20261013_2860452.shtml",
    note: "本期录入已核对的白名单条目；公告名单其余条目及分类仍在持续结构化。"
  },
  {
    id: "wuchang-2026-09-29",
    districtCode: "420106",
    districtLabel: "武昌区",
    title: "武昌区校外培训机构“白、灰、黑”名单（第十一期）",
    authority: "武昌区教育局",
    sourceDate: "2026-09-29",
    publishedAt: "2026-09-29",
    url: "https://www.wuchang.gov.cn/ydd/sy_30000/gsgg_30002/202609/t20260929_2855762.html",
    note: "首期录入公告白名单前20条；不代表武昌区名单总量。"
  },
  {
    id: "qingshan-2026-03-23",
    districtCode: "420107",
    districtLabel: "青山区",
    title: "青山区校外培训机构“白、灰、黑”名单更新",
    authority: "青山区教育局",
    sourceDate: "2026-03-23",
    publishedAt: "2026-03-25",
    url: "https://www.qingshan.gov.cn/sy/gsgg/202603/t20260325_2744696_app.shtml",
    note: "首期录入公告白名单前6条；该来源早于其他三个区的2026年第三季度名单。"
  },
  {"id":"jianghan-2026-06-16","districtCode":"420103","districtLabel":"江汉区","title":"江汉区校外培训机构“白、灰、黑”名单（公示）2026年6月","authority":"江汉区教育局","sourceDate":"2026-06-16","publishedAt":"2026-06-16","url":"https://www.jianghan.gov.cn/zfxxgk/fdzdgknr/gysyjs/jy2/zcxx_69543/202606/t20260616_2777789.shtml","totals":{"white":69,"gray":1,"black":2},"scopeType":"district","note":"公告全量转录；72条。2026-12-16重新打开原公告核对，仍为历史名单，不证明当前经营。"},
  {"id":"jiangan-2026-10-08","districtCode":"420102","districtLabel":"江岸区","title":"江岸区校外培训机构“白、灰、黑”名单","authority":"江岸区教育局","sourceDate":"2026-10-08","publishedAt":"2026-10-08","url":"https://www.jiangan.gov.cn/bmzl/qjyj/gsgg/202610/t20261008_2857689.shtml","totals":{"white":156,"gray":13,"black":7},"scopeType":"district","note":"部分转录（白名单1—33）；33条。2026-12-16重新打开原公告核对，仍为历史名单，不证明当前经营。"}
];

export const INSTITUTION_RECORDS: InstitutionRecord[] = [
  // Wuhan Economic Development Zone: selected entries from the complete Q3 official white/gray/black count.
  { id:"whkfq-taigao", entityName:"武汉经济技术开发区太高教育培训学校有限公司", districtCode:"zone-whkfq", scopeType:"development_zone", sourceId:"whkfq-2026-q3", address:"武汉市经济技术开发区润枫国际办公楼", rawCategory:"学科类", category:"academic", officialStatus:"white", locationPrecision:"district" },
  { id:"whkfq-ef", entityName:"武汉市经济技术开发区英孚文化艺术培训有限公司", districtCode:"zone-whkfq", scopeType:"development_zone", sourceId:"whkfq-2026-q3", address:"江城大道408号永旺梦乐城武汉经开（B座2层）B208b", rawCategory:"文化艺术类", category:"arts", officialStatus:"white", brandHint:"英孚", locationPrecision:"district" },
  { id:"whkfq-langlang", entityName:"武汉经济技术开发区琅琅培训学校有限公司", districtCode:"zone-whkfq", scopeType:"development_zone", sourceId:"whkfq-2026-q3", address:"武汉经济技术开发区4R2地块金凯购物中心3层C-05-2商铺", rawCategory:"科技类", category:"technology", officialStatus:"white", brandHint:"琅琅", locationPrecision:"district" },
  { id:"whkfq-yingweilai", entityName:"武汉经开区赢未来培训学校有限公司", districtCode:"zone-whkfq", scopeType:"development_zone", sourceId:"whkfq-2026-q3", address:"武汉经济技术开发区3R地块湘隆时代商业中心B区1栋三层11-42（A区）", rawCategory:"科技类", category:"technology", officialStatus:"white", brandHint:"赢未来", locationPrecision:"district" },
  { id:"whkfq-xingduofen", entityName:"武汉经济技术开发区星多芬艺术培训学校有限公司", districtCode:"zone-whkfq", scopeType:"development_zone", sourceId:"whkfq-2026-q3", address:"6R2地块博学华府1栋4层4室商铺", rawCategory:"文化艺术类", category:"arts", officialStatus:"gray", officialRemark:"未资金监管", locationPrecision:"district" },
  { id:"whkfq-kayi", entityName:"武汉经济技术开发区卡义科技教育培训学校有限公司", districtCode:"zone-whkfq", scopeType:"development_zone", sourceId:"whkfq-2026-q3", address:"武汉经济技术开发区经开万达广场A区购物中心万达百货2层2F-01、02、03", rawCategory:"科技类", category:"technology", officialStatus:"gray", officialRemark:"未年检，异址后未完成地址变更", locationPrecision:"district" },
  { id:"whkfq-aier", entityName:"武汉经济技术开发区艾儿思玉珠教育培训学校有限公司", districtCode:"zone-whkfq", scopeType:"development_zone", sourceId:"whkfq-2026-q3", address:"江城大道408号永旺梦乐城3层区域NO.A376", rawCategory:"文化艺术类", category:"arts", officialStatus:"black", officialRemark:"官方公告备注：投诉退费多", locationPrecision:"district" },
  { id:"whkfq-kending", entityName:"武汉经济技术开发区垦丁教育培训学校有限公司", districtCode:"zone-whkfq", scopeType:"development_zone", sourceId:"whkfq-2026-q3", address:"武汉经济技术开发区28R地块金色港湾3期22栋47-1、47-2、48-1、48-2、49-1、49-2、50-1、50-2号商铺", rawCategory:"文化艺术类", category:"arts", officialStatus:"black", officialRemark:"官方公告备注：停办未注销", locationPrecision:"district" },

  // Dongxihu: seven official white-list entries transcribed from the 2026-09-24 snapshot.
  { id:"dxh-jingchu", entityName:"武汉市东西湖区荆楚培训学校", districtCode:"420112", sourceId:"dxh-2026-09-24", address:"武汉市东西湖区吴家山街东吴大道以南、五环路东的大泽中心广场裙楼三楼9—17号", rawCategory:"学科类", category:"academic", officialStatus:"white", locationPrecision:"district" },
  { id:"dxh-qingsong", entityName:"武汉市东西湖区轻松国文培训学校", districtCode:"420112", sourceId:"dxh-2026-09-24", address:"东西湖区吴家山中心广场裙楼四楼", rawCategory:"学科类", category:"academic", officialStatus:"white", brandHint:"轻松国文", locationPrecision:"district" },
  { id:"dxh-boli", entityName:"武汉市东西湖区博立文化培训学校", districtCode:"420112", sourceId:"dxh-2026-09-24", address:"武汉市东西湖区吴家山博大学府5栋10号、11号商铺", rawCategory:"学科类", category:"academic", officialStatus:"white", locationPrecision:"district" },
  { id:"dxh-baite", entityName:"武汉市东西湖区佰特培训学校", districtCode:"420112", sourceId:"dxh-2026-09-24", address:"东西湖区走马岭街道办事处场部宿舍289号林果大队还建小区三期12栋/单元1—2层6号、7号", rawCategory:"学科类", category:"academic", officialStatus:"white", locationPrecision:"district" },
  { id:"dxh-xueyusi", entityName:"武汉市东西湖区学与思文化培训学校", districtCode:"420112", sourceId:"dxh-2026-09-24", address:"东西湖区径河街新城十一路恒大嘉园小区北面、恒大嘉园学校对面", rawCategory:"学科类", category:"academic", officialStatus:"white", locationPrecision:"district" },
  { id:"dxh-yidiantong", entityName:"武汉市东西湖区一点通文化培训学校", districtCode:"420112", sourceId:"dxh-2026-09-24", address:"武汉市东西湖区常青花园十小区常青公寓A栋二楼", rawCategory:"学科类", category:"academic", officialStatus:"white", locationPrecision:"district", brandHint:"一点通" },
  { id:"dxh-huiquan", entityName:"武汉市东西湖区慧泉培训学校", districtCode:"420112", sourceId:"dxh-2026-09-24", address:"武汉市东西湖区常青花园中央商业街1号楼4层", rawCategory:"学科类", category:"academic", officialStatus:"white", brandHint:"慧泉", locationPrecision:"district" },

  // Wuchang: first 20 white-list entries in the 2026-09-29 official notice.
  { id:"wc-gezhimingxin", entityName:"武汉市武昌区格致明心文化教育培训学校", districtCode:"420106", sourceId:"wuchang-2026-09-29", address:"武昌区友谊大道2号（老中山路379号）2008新长江广场3层2室", rawCategory:"学科类", category:"academic", officialStatus:"white", brandHint:"格致明心", locationPrecision:"district" },
  { id:"wc-bubusheng", entityName:"武汉市武昌区步步升文化教育培训学校", districtCode:"420106", sourceId:"wuchang-2026-09-29", address:"武昌区中南路街武珞路442号中南国际城AB座4层3室", rawCategory:"学科类", category:"academic", officialStatus:"white", locationPrecision:"district" },
  { id:"wc-jingchuchao", entityName:"武汉市武昌区荆楚潮文化教育培训学校", districtCode:"420106", sourceId:"wuchang-2026-09-29", address:"武昌区中南一路3号嘉园大厦1栋Z层ADEF", rawCategory:"学科类", category:"academic", officialStatus:"white", brandHint:"荆楚潮", locationPrecision:"district" },
  { id:"wc-qinmin", entityName:"武汉市武昌区亲民南湖文化教育培训学校", districtCode:"420106", sourceId:"wuchang-2026-09-29", address:"武昌区南湖沁康园1.3—4栋栋间商业门面1-2层5室、6层", rawCategory:"学科类", category:"academic", officialStatus:"white", locationPrecision:"district" },
  { id:"wc-xingyang", entityName:"武汉市武昌区星阳教育培训学校", districtCode:"420106", sourceId:"wuchang-2026-09-29", address:"武昌区中北路126号尚城国际（德成中心）二层1室A1区", rawCategory:"学科类", category:"academic", officialStatus:"white", locationPrecision:"district" },
  { id:"wc-haoxue", entityName:"武汉市武昌区好学汇才文化教育培训学校", districtCode:"420106", sourceId:"wuchang-2026-09-29", address:"武昌区武珞路282号思特大厦三楼", rawCategory:"学科类", category:"academic", officialStatus:"white", locationPrecision:"district" },
  { id:"wc-yubei", entityName:"武汉市武昌区优贝精睿文化教育培训学校", districtCode:"420106", sourceId:"wuchang-2026-09-29", address:"武汉市武昌区紫阳街南湖中央花园购物中心（南湖都会）C区二层5—7、9—17、22—23号商铺", rawCategory:"学科类", category:"academic", officialStatus:"white", locationPrecision:"district" },
  { id:"wc-yueweitang", entityName:"武汉市武昌区阅微堂文化教育培训学校", districtCode:"420106", sourceId:"wuchang-2026-09-29", address:"武昌区中南路10号鹏程时代4层1号（部分）和2号（部分）", rawCategory:"学科类", category:"academic", officialStatus:"white", locationPrecision:"district" },
  { id:"wc-tuxin", entityName:"武汉市武昌区图心文化教育培训学校", districtCode:"420106", sourceId:"wuchang-2026-09-29", address:"武昌区中南路街中南二路22号奥山创意街区1、2栋2层1号29号房屋", rawCategory:"学科类", category:"academic", officialStatus:"white", locationPrecision:"district" },
  { id:"wc-chuangyoutang", entityName:"武汉市武昌区创优堂文化教育培训学校", districtCode:"420106", sourceId:"wuchang-2026-09-29", address:"武汉市武昌区中北路118号复地东湖国际一期商业A栋三楼", rawCategory:"学科类", category:"academic", officialStatus:"white", locationPrecision:"district" },
  { id:"wc-xintianhuakai", entityName:"武汉市武昌区心田花开文化教育培训学校", districtCode:"420106", sourceId:"wuchang-2026-09-29", address:"武昌区中北路95—101号海山·金谷天城3栋2层1室", rawCategory:"学科类", category:"academic", officialStatus:"white", brandHint:"心田花开", locationPrecision:"district" },
  { id:"wc-xinjiyuan", entityName:"武汉新纪元外语培训学校", districtCode:"420106", sourceId:"wuchang-2026-09-29", address:"水果湖横路38号", rawCategory:"学科类", category:"academic", officialStatus:"white", brandHint:"新纪元", locationPrecision:"district" },
  { id:"wc-linghang", entityName:"武汉市武昌区领航英语培训学校", districtCode:"420106", sourceId:"wuchang-2026-09-29", address:"武昌南湖风华未城祺善坊6栋一层2号", rawCategory:"学科类", category:"academic", officialStatus:"white", locationPrecision:"district" },
  { id:"wc-jinseyangguang", entityName:"武汉市武昌区金色阳光教育培训学校", districtCode:"420106", sourceId:"wuchang-2026-09-29", address:"武汉市武昌区中山路368号金涛铭座B601—1601", rawCategory:"学科类", category:"academic", officialStatus:"white", locationPrecision:"district" },
  { id:"wc-youjie", entityName:"武汉市武昌区优杰教育培训学校", districtCode:"420106", sourceId:"wuchang-2026-09-29", address:"武昌区长虹桥39号（伟业佳苑内）", rawCategory:"学科类", category:"academic", officialStatus:"white", locationPrecision:"district" },
  { id:"wc-hanlin", entityName:"武汉市武昌翰林教育培训学校", districtCode:"420106", sourceId:"wuchang-2026-09-29", address:"武汉市武昌区粮道街223号怡海大厦", rawCategory:"学科类", category:"academic", officialStatus:"white", locationPrecision:"district" },
  { id:"wc-xinhui", entityName:"武汉市武昌区新慧培训学校", districtCode:"420106", sourceId:"wuchang-2026-09-29", address:"武昌区首义路商会大厦七楼", rawCategory:"学科类", category:"academic", officialStatus:"white", locationPrecision:"district" },
  { id:"wc-damengyuan", entityName:"武汉市武昌区达梦圆培训学校", districtCode:"420106", sourceId:"wuchang-2026-09-29", address:"武汉市武昌区武珞路中南国际城B1座11楼", rawCategory:"学科类", category:"academic", officialStatus:"white", locationPrecision:"district" },
  { id:"wc-hanbo", entityName:"武汉市武昌区翰博教育培训学校", districtCode:"420106", sourceId:"wuchang-2026-09-29", address:"武汉市武昌区南湖中央花园购物中心D区第二层1号商铺", rawCategory:"学科类", category:"academic", officialStatus:"white", locationPrecision:"district" },
  { id:"wc-xindongfang", entityName:"武汉新东方培训学校", districtCode:"420106", sourceId:"wuchang-2026-09-29", address:"中南一路3号嘉园大厦1、2栋3层1室", rawCategory:"学科类", category:"academic", officialStatus:"white", brandHint:"新东方", locationPrecision:"district" },

  // Qingshan: first six white-list entries in the 2026-03-23 official notice.
  { id:"qs-jingchuchao", entityName:"武汉市青山区荆楚潮教育培训学校", districtCode:"420107", sourceId:"qingshan-2026-03-23", address:"湖北省武汉市青山区青城国际二号楼商铺2-1号", rawCategory:"学科类", category:"academic", officialStatus:"white", brandHint:"荆楚潮", locationPrecision:"district" },
  { id:"qs-121", entityName:"武汉市青山区121培训学校", districtCode:"420107", sourceId:"qingshan-2026-03-23", address:"湖北省武汉市青山区健吾假日广场B栋3楼", rawCategory:"学科类", category:"academic", officialStatus:"white", locationPrecision:"district" },
  { id:"qs-weilaizhixing", entityName:"武汉市青山区未来之星教育培训学校", districtCode:"420107", sourceId:"qingshan-2026-03-23", address:"湖北省武汉市青山区工业大道20号（新家园二楼）", rawCategory:"学科类", category:"academic", officialStatus:"white", locationPrecision:"district", brandHint:"未来之星" },
  { id:"qs-zhuangyuan", entityName:"武汉市青山区状元兴天下教育培训学校有限公司", districtCode:"420107", sourceId:"qingshan-2026-03-23", address:"武汉市青山区冶金大道与工业一路交汇处铁头江南御景项目商业街D-3层2、3、4、5号商铺", rawCategory:"学科类", category:"academic", officialStatus:"white", locationPrecision:"district" },
  { id:"qs-xierpu", entityName:"武汉市青山区希尔普培训学校", districtCode:"420107", sourceId:"qingshan-2026-03-23", address:"青山区钢花村街坊120小区21门附2号武钢兴达公司第3层", rawCategory:"学科类", category:"academic", officialStatus:"white", locationPrecision:"district" },
  { id:"qs-bojin", entityName:"武汉市青山区铂金教育培训学校有限公司", districtCode:"420107", sourceId:"qingshan-2026-03-23", address:"武汉市青山区13街坊一江璟城第一期A10号楼三层3-7号房", rawCategory:"学科类", category:"academic", officialStatus:"white", locationPrecision:"district", brandHint:"铂金教育" },
  // Consolidated official snapshot records; source serials preserved.
  {"id":"jianghan-2026-06-16-white-1","entityName":"武汉市江汉区新航道英语培训学校","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"江汉区解放大道358号武汉广场40层8-14室","rawCategory":"学科类","category":"academic","officialStatus":"white","locationPrecision":"district","originalSerial":1},
  {"id":"jianghan-2026-06-16-white-2","entityName":"武汉市江汉区平成语言培训学校","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"武汉市江汉区精武路17号越秀国际金融汇T2写字楼地上四层T2-404，T2-405，T2-406","rawCategory":"学科类","category":"academic","officialStatus":"white","locationPrecision":"district","originalSerial":2},
  {"id":"jianghan-2026-06-16-white-3","entityName":"武汉市江汉区国子学教育培训学校有限公司","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"武汉市江汉区单洞三路东侧万科金色家园一期1栋2层8-1、8-2、7-2室","rawCategory":"学科类","category":"academic","officialStatus":"white","locationPrecision":"district","originalSerial":3},
  {"id":"jianghan-2026-06-16-white-4","entityName":"武汉市江汉区慧泉培训学校","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"武汉市江汉区万松园路100号4楼2号","rawCategory":"学科类","category":"academic","officialStatus":"white","locationPrecision":"district","originalSerial":4,"brandHint":"慧泉"},
  {"id":"jianghan-2026-06-16-white-5","entityName":"武汉市江汉区奥欣名阁文化教育培训学校","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"武汉市江汉区常青三路与新湾一路路口金雅大厦五楼","rawCategory":"学科类","category":"academic","officialStatus":"white","locationPrecision":"district","originalSerial":5},
  {"id":"jianghan-2026-06-16-white-6","entityName":"武汉市江汉区好学励勤教育培训学校","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"武汉市江汉区中央商务区泛海国际SOHO城5栋3层3号商铺","rawCategory":"学科类","category":"academic","officialStatus":"white","locationPrecision":"district","originalSerial":6},
  {"id":"jianghan-2026-06-16-white-7","entityName":"武汉市江汉区亲民文化教育培训学校","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"武汉市江汉区中山大道805-807号1-2层","rawCategory":"学科类","category":"academic","officialStatus":"white","locationPrecision":"district","originalSerial":7,"brandHint":"亲民"},
  {"id":"jianghan-2026-06-16-white-8","entityName":"武汉市江汉区一点通乐思文化教育培训学校","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"武汉市江汉区汉兴街辖区内常青南园A1-1-1商铺二楼","rawCategory":"学科类","category":"academic","officialStatus":"white","locationPrecision":"district","originalSerial":8},
  {"id":"jianghan-2026-06-16-white-9","entityName":"武汉市江汉区睿明培训学校有限公司","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"江汉区妙墩路17号天仙大厦2层1号","rawCategory":"科技类","category":"technology","officialStatus":"white","locationPrecision":"district","originalSerial":9},
  {"id":"jianghan-2026-06-16-white-10","entityName":"武汉市江汉区智慧狐科技教育培训学校有限公司","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"湖北省武汉市江汉区唐家墩路197号顶琇国际城C区8、9栋/单元1-2层商4号","rawCategory":"科技类","category":"technology","officialStatus":"white","locationPrecision":"district","originalSerial":10},
  {"id":"jianghan-2026-06-16-white-11","entityName":"卡巴机器人新唐万科店","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"武汉市江汉区常青一路218号新唐万科广场步行街3层3/7号铺","rawCategory":"科技类","category":"technology","officialStatus":"white","locationPrecision":"district","originalSerial":11,"brandHint":"卡巴机器人"},
  {"id":"jianghan-2026-06-16-white-12","entityName":"卡巴机器人泛海CBD店","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"江汉区中央商务区云彩路198号范湖万达广场三楼","rawCategory":"科技类","category":"technology","officialStatus":"white","locationPrecision":"district","originalSerial":12,"brandHint":"卡巴机器人"},
  {"id":"jianghan-2026-06-16-white-13","entityName":"武汉市江汉区高途趣学科技教育培训学校有限公司","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"江汉区解放大道1381号大洋中心3楼","rawCategory":"科技类","category":"technology","officialStatus":"white","locationPrecision":"district","originalSerial":13,"brandHint":"高途"},
  {"id":"jianghan-2026-06-16-white-14","entityName":"武汉市江汉区荟育人博学培训学校有限公司","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"武汉市江汉区前进四路160号(现86号)2层","rawCategory":"文化艺术类","category":"arts","officialStatus":"white","locationPrecision":"district","originalSerial":14},
  {"id":"jianghan-2026-06-16-white-15","entityName":"武汉市江汉区莱亚赫拉艺术培训学校有限公司","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"武汉市江汉区解放大道循礼门1381号F2层","rawCategory":"文化艺术类","category":"arts","officialStatus":"white","locationPrecision":"district","originalSerial":15},
  {"id":"jianghan-2026-06-16-white-16","entityName":"武汉市江汉区英孚培训学校","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"武汉市江汉区唐家墩路5号武汉菱角湖广场3F-A室","rawCategory":"文化艺术类","category":"arts","officialStatus":"white","locationPrecision":"district","originalSerial":16,"brandHint":"英孚"},
  {"id":"jianghan-2026-06-16-white-17","entityName":"武汉市江汉区优你可培训学校有限公司","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"武汉市江汉区新华下路183号中央锦城A栋2F","rawCategory":"文化艺术类","category":"arts","officialStatus":"white","locationPrecision":"district","originalSerial":17},
  {"id":"jianghan-2026-06-16-white-18","entityName":"武汉市江汉区启明尚智培训学校有限公司","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"武汉市江汉区妙墩路17号天仙大厦4层","rawCategory":"文化艺术类","category":"arts","officialStatus":"white","locationPrecision":"district","originalSerial":18},
  {"id":"jianghan-2026-06-16-white-19","entityName":"武汉市江汉区赫德森培训学校有限公司","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"武汉市江汉区解放大道686号世贸广场三楼","rawCategory":"文化艺术类","category":"arts","officialStatus":"white","locationPrecision":"district","originalSerial":19},
  {"id":"jianghan-2026-06-16-white-20","entityName":"武汉市江汉区云顶教育培训学校有限公司","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"武汉市江汉区中央商务区泛海国际SOHO城（一期）商业1、2、7栋3层6室","rawCategory":"文化艺术类","category":"arts","officialStatus":"white","locationPrecision":"district","originalSerial":20},
  {"id":"jianghan-2026-06-16-white-21","entityName":"武汉市江汉区西瓜绘培训学校有限公司","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"武汉市江汉区航空路汉口新界广场4号楼/单元1层","rawCategory":"文化艺术类","category":"arts","officialStatus":"white","locationPrecision":"district","originalSerial":21},
  {"id":"jianghan-2026-06-16-white-22","entityName":"武汉市江汉区莫林艺树家艺术培训学校有限公司","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"武汉市江汉区中央商务区泛海国际居住区桂海园2号商业栋/单元1-2层商11号","rawCategory":"文化艺术类","category":"arts","officialStatus":"white","locationPrecision":"district","originalSerial":22},
  {"id":"jianghan-2026-06-16-white-23","entityName":"武汉市江汉区臻萃艺术培训学校有限公司","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"武汉市江汉区航空路汉口新界广场4号楼2层19-23号商铺","rawCategory":"文化艺术类","category":"arts","officialStatus":"white","locationPrecision":"district","originalSerial":23},
  {"id":"jianghan-2026-06-16-white-24","entityName":"武汉市江汉区米娜培训学校有限责任公司","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"武汉市江汉区常青一路88号金色雅园C区06栋02号一、二层","rawCategory":"文化艺术类","category":"arts","officialStatus":"white","locationPrecision":"district","originalSerial":24},
  {"id":"jianghan-2026-06-16-white-25","entityName":"武汉市江汉区司梵艺术培训学校有限责任公司","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"武汉市江汉区新湾路9号中国水电-盛世江城项目一期A栋商业/单元1-2层（4）（6）（8）（9）（12）（13）（15）商号","rawCategory":"文化艺术类","category":"arts","officialStatus":"white","locationPrecision":"district","originalSerial":25},
  {"id":"jianghan-2026-06-16-white-26","entityName":"武汉市江汉区黄大维教育培训学校有限公司","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"武汉市新华下路园丁苑7#，9A,9B,11#一层3-1室","rawCategory":"文化艺术类","category":"arts","officialStatus":"white","locationPrecision":"district","originalSerial":26},
  {"id":"jianghan-2026-06-16-white-27","entityName":"武汉市江汉区酷酷熊艺学培训学校有限公司","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"武汉市江汉区姑嫂树路12号A-2层A-2F-059、A-2F-058单元2-85号商铺","rawCategory":"文化艺术类","category":"arts","officialStatus":"white","locationPrecision":"district","originalSerial":27},
  {"id":"jianghan-2026-06-16-white-28","entityName":"武汉市江汉区哆来咪艺术培训学校有限公司","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"武汉市江汉区常青一路88号金色雅园C区5栋2层1室","rawCategory":"文化艺术类","category":"arts","officialStatus":"white","locationPrecision":"district","originalSerial":28},
  {"id":"jianghan-2026-06-16-white-29","entityName":"武汉市江汉区望之向艺术培训学校有限公司","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"武汉市江汉区姑嫂树路8号新华家园A区3层1室3121-3122商铺","rawCategory":"文化艺术类","category":"arts","officialStatus":"white","locationPrecision":"district","originalSerial":29},
  {"id":"jianghan-2026-06-16-white-30","entityName":"武汉市江汉区祺星嬡艺术培训学校有限公司","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"武汉市江汉区新华路与常青一路交汇处K3地块商业楼2层15号商铺","rawCategory":"文化艺术类","category":"arts","officialStatus":"white","locationPrecision":"district","originalSerial":30},
  {"id":"jianghan-2026-06-16-white-31","entityName":"武汉市江汉区曼步艺术培训学校有限责任公司","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"武汉市江汉区姑嫂树村常青南园三期C-1栋1-2层商1","rawCategory":"文化艺术类","category":"arts","officialStatus":"white","locationPrecision":"district","originalSerial":31},
  {"id":"jianghan-2026-06-16-white-32","entityName":"武汉市江汉区拓之维艺术培训学校有限公司","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"武汉市江汉区姑嫂树村常青南园三期C-2栋1-2层商1","rawCategory":"文化艺术类","category":"arts","officialStatus":"white","locationPrecision":"district","originalSerial":32},
  {"id":"jianghan-2026-06-16-white-33","entityName":"武汉市江汉区诗意艺术培训学校有限公司","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"武汉市江汉区姑嫂树路8号新华家园A区3层1室3108商铺","rawCategory":"文化艺术类","category":"arts","officialStatus":"white","locationPrecision":"district","originalSerial":33},
  {"id":"jianghan-2026-06-16-white-34","entityName":"武汉市江汉区飞舞时光艺术教育培训学校有限公司","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"武汉市江汉区姑嫂树9号季佳荟•新华家园AXH1F3109-3110号","rawCategory":"文化艺术类","category":"arts","officialStatus":"white","locationPrecision":"district","originalSerial":34},
  {"id":"jianghan-2026-06-16-white-35","entityName":"武汉市江汉区新汇熠艺术教育培训学校有限公司","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"武汉市江汉区新华路129号远东花苑商铺1层110房及2楼局部","rawCategory":"文化艺术类","category":"arts","officialStatus":"white","locationPrecision":"district","originalSerial":35},
  {"id":"jianghan-2026-06-16-white-36","entityName":"武汉市江汉区新汇雅艺术教育培训学校有限公司","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"武汉市江汉区姑嫂树路8号季佳·荟新华家园AXH1F3116商铺","rawCategory":"文化艺术类","category":"arts","officialStatus":"white","locationPrecision":"district","originalSerial":36},
  {"id":"jianghan-2026-06-16-white-37","entityName":"武汉市江汉区朵兰创意艺术教育培训学校有限责任公司","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"武汉市江汉区精武路越秀国际金融汇A地块第3栋第1-2层商4、5号房","rawCategory":"文化艺术类","category":"arts","officialStatus":"white","locationPrecision":"district","originalSerial":37},
  {"id":"jianghan-2026-06-16-white-38","entityName":"武汉市江汉区章桐艺术教育培训学校有限责任公司","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"武汉市江汉区泛海国际居住区·樱海园1.2栋\\单元1-2层17室","rawCategory":"文化艺术类","category":"arts","officialStatus":"white","locationPrecision":"district","originalSerial":38},
  {"id":"jianghan-2026-06-16-white-39","entityName":"武汉市江汉区安卡尔艺术培训学校有限公司","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"武汉市江汉区精武路1号越秀国金天地三层L3017号商铺","rawCategory":"文化艺术类","category":"arts","officialStatus":"white","locationPrecision":"district","originalSerial":39},
  {"id":"jianghan-2026-06-16-white-40","entityName":"武汉市爱思教育咨询有限责任公司","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"江汉区姑嫂树村常青南园三期第A-1、A-2、A-3裙楼1-2层12号房","rawCategory":"文化艺术类","category":"arts","officialStatus":"white","locationPrecision":"district","originalSerial":40},
  {"id":"jianghan-2026-06-16-white-41","entityName":"武汉市江汉区朵兰爱创艺术教育培训学校有限责任公司","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"武汉市江汉区新华街精武路10号附1号越秀·国际金融汇二期10栋/单元1-2层（5）商号、（6）商号","rawCategory":"文化艺术类","category":"arts","officialStatus":"white","locationPrecision":"district","originalSerial":41},
  {"id":"jianghan-2026-06-16-white-42","entityName":"武汉市江汉区星声代艺术教育培训学校有限公司","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"武汉市江汉区常青一路218号武汉新唐万科广场第MA栋L3层03-02号","rawCategory":"文化艺术类","category":"arts","officialStatus":"white","locationPrecision":"district","originalSerial":42},
  {"id":"jianghan-2026-06-16-white-43","entityName":"武汉市江汉区诞诗艺术培训学校有限公司","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"武汉市江汉区福星华府K3地块1幢1单元1-2层17、18号","rawCategory":"文化艺术类","category":"arts","officialStatus":"white","locationPrecision":"district","originalSerial":43},
  {"id":"jianghan-2026-06-16-white-44","entityName":"武汉市江汉区笔墨间艺术培训学校有限公司","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"武汉市江汉区常青一路218号新唐万科广场第MA栋，第L2层02-03号商铺","rawCategory":"文化艺术类","category":"arts","officialStatus":"white","locationPrecision":"district","originalSerial":44},
  {"id":"jianghan-2026-06-16-white-45","entityName":"江汉区乐音树下艺术教育培训学校有限公司","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"湖北省武汉市江汉区京汉大道661号4栋2层","rawCategory":"文化艺术类","category":"arts","officialStatus":"white","locationPrecision":"district","originalSerial":45},
  {"id":"jianghan-2026-06-16-white-46","entityName":"武汉市江汉区童声园培训学校有限公司","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"武汉市江汉区新湾二路48号金色雅园商铺（长港路地铁E口二楼）","rawCategory":"文化艺术类","category":"arts","officialStatus":"white","locationPrecision":"district","originalSerial":46},
  {"id":"jianghan-2026-06-16-white-47","entityName":"湖北省长江广电艺术培训学校有限公司","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"武汉市江汉区解放大道686号武汉世界贸易大厦三层","rawCategory":"文化艺术类","category":"arts","officialStatus":"white","locationPrecision":"district","originalSerial":47},
  {"id":"jianghan-2026-06-16-white-48","entityName":"武汉市江汉区森炎鑫艺术培训学校有限公司","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"武汉市江汉区常青一路210号学林华府3栋1-2层商4室","rawCategory":"文化艺术类","category":"arts","officialStatus":"white","locationPrecision":"district","originalSerial":48},
  {"id":"jianghan-2026-06-16-white-49","entityName":"武汉市江汉区欣舞动七彩光艺术教育培训学校有限公司","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"武汉市江汉区唐家墩路5号武汉菱角湖广场A区3层次主2室","rawCategory":"文化艺术类","category":"arts","officialStatus":"white","locationPrecision":"district","originalSerial":49},
  {"id":"jianghan-2026-06-16-white-50","entityName":"武汉市武昌区新东方艺术教育培训学校有限公司循礼门分公司","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"武汉市江汉区解放大道1381号大洋晶典A馆A-2F-04、A-2F-05","rawCategory":"文化艺术类","category":"arts","officialStatus":"white","locationPrecision":"district","originalSerial":50,"brandHint":"新东方"},
  {"id":"jianghan-2026-06-16-white-51","entityName":"武汉市武昌区新东方艺术教育培训学校有限公司新唐万科分公司","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"武汉市江汉区常青一路218号新唐万科广场三层16、17号","rawCategory":"文化艺术类","category":"arts","officialStatus":"white","locationPrecision":"district","originalSerial":51,"brandHint":"新东方"},
  {"id":"jianghan-2026-06-16-white-52","entityName":"武汉市江汉区悦舞闪亮星艺术培训学校有限公司","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"武汉市江汉区淮海南路401号泛海生活广场5层L5-2/3号商铺","rawCategory":"文化艺术类","category":"arts","officialStatus":"white","locationPrecision":"district","originalSerial":52},
  {"id":"jianghan-2026-06-16-white-53","entityName":"武汉市江汉区柏恩贝俐艺术培训学校有限公司","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"武汉市江汉区北湖西路6号西北湖凤凰城1号楼商网2层7室、8室","rawCategory":"文化艺术类","category":"arts","officialStatus":"white","locationPrecision":"district","originalSerial":53},
  {"id":"jianghan-2026-06-16-white-54","entityName":"武汉市江汉区酷酷熊美学艺术培训学校有限公司","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"武汉市江汉区唐家墩路5号武汉菱角湖万达广场2F08,2F-17商铺","rawCategory":"文化艺术类","category":"arts","officialStatus":"white","locationPrecision":"district","originalSerial":54},
  {"id":"jianghan-2026-06-16-white-55","entityName":"武汉市江汉区水龙吟培训学校有限公司","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"武汉市江汉区浩海小区特一号一楼","rawCategory":"文化艺术类","category":"arts","officialStatus":"white","locationPrecision":"district","originalSerial":55},
  {"id":"jianghan-2026-06-16-white-56","entityName":"永尚剑乐汇（湖北）体育文化有限公司（击剑）","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"江汉区新华路468号CFD时代财富中心商号3楼QL-3-1号","rawCategory":"体 育 类","category":"sports","officialStatus":"white","locationPrecision":"district","originalSerial":56},
  {"id":"jianghan-2026-06-16-white-57","entityName":"武汉智体跬步体育文化发展有限公司","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"江汉区江达路22号常青公园智体跬步网球馆","rawCategory":"体 育 类","category":"sports","officialStatus":"white","locationPrecision":"district","originalSerial":57},
  {"id":"jianghan-2026-06-16-white-58","entityName":"武汉鸿瑞翔航空运动发展有限公司江汉分公司","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"新华路17号新华路体育中心14门一层005-006","rawCategory":"体 育 类","category":"sports","officialStatus":"white","locationPrecision":"district","originalSerial":58},
  {"id":"jianghan-2026-06-16-white-59","entityName":"武汉市全明星滑冰体育文化有限公司","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"江汉区解放大首690号6层","rawCategory":"体 育 类","category":"sports","officialStatus":"white","locationPrecision":"district","originalSerial":59},
  {"id":"jianghan-2026-06-16-white-60","entityName":"武汉汉兴体育发展有限公司","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"江汉区常青三路65号附1号","rawCategory":"体 育 类","category":"sports","officialStatus":"white","locationPrecision":"district","originalSerial":60},
  {"id":"jianghan-2026-06-16-white-61","entityName":"武汉市江汉武术学校","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"江汉区新华路体育场14号门对面原幼儿园二屋、三屋部分教室及舞蹈室","rawCategory":"体 育 类","category":"sports","officialStatus":"white","locationPrecision":"district","originalSerial":61},
  {"id":"jianghan-2026-06-16-white-62","entityName":"武汉砾行体育运动服务有限公司","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"武汉市江汉区新华路体育场17号新华路体育中心12门2楼","rawCategory":"体 育 类","category":"sports","officialStatus":"white","locationPrecision":"district","originalSerial":62},
  {"id":"jianghan-2026-06-16-white-63","entityName":"武汉海德体育管理有限公司","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"江汉区红旗渠路88号金色雅园一期会所","rawCategory":"体 育 类","category":"sports","officialStatus":"white","locationPrecision":"district","originalSerial":63},
  {"id":"jianghan-2026-06-16-white-64","entityName":"湖北千百尚体育文化发展有限公司","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"江汉区江达路22号常青公园内办公室一层","rawCategory":"体 育 类","category":"sports","officialStatus":"white","locationPrecision":"district","originalSerial":64},
  {"id":"jianghan-2026-06-16-white-65","entityName":"乐球体育俱乐部（武汉）有限公司","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"范湖菱角湖万达广场-1楼B1F-次主7","rawCategory":"体 育 类","category":"sports","officialStatus":"white","locationPrecision":"district","originalSerial":65},
  {"id":"jianghan-2026-06-16-white-66","entityName":"武汉标靶体育文化发展有限公司","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"武汉市江汉区香港路390号","rawCategory":"体 育 类","category":"sports","officialStatus":"white","locationPrecision":"district","originalSerial":66},
  {"id":"jianghan-2026-06-16-white-67","entityName":"武汉敏杰体育发展有限公司","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"武汉市江汉区菱角湖万达A区2F-23-2号商铺","rawCategory":"体 育 类","category":"sports","officialStatus":"white","locationPrecision":"district","originalSerial":67},
  {"id":"jianghan-2026-06-16-white-68","entityName":"武汉市铳毅堂国际体育发展有限公司","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"湖北省武汉市江汉区新华路247号汉口文体中心B座四楼03号","rawCategory":"体 育 类","category":"sports","officialStatus":"white","locationPrecision":"district","originalSerial":68},
  {"id":"jianghan-2026-06-16-white-69","entityName":"泛海物业管理武汉有限公司一分公司","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"武汉市江汉区泛海国际居住区桂海园商业栋/单元-1-2层1号-1","rawCategory":"体 育 类","category":"sports","officialStatus":"white","locationPrecision":"district","originalSerial":69},
  {"id":"jianghan-2026-06-16-gray-1","entityName":"武汉铭勇体适能泛海运营管理有限公司","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"武汉市江汉区中央商务区泛海国际居住区·樱海园4栋1层1-1室1号","rawCategory":"体 育 类","category":"sports","officialStatus":"gray","locationPrecision":"district","originalSerial":1},
  {"id":"jianghan-2026-06-16-black-1","entityName":"武汉悦学悦悦学教育咨询有限公司","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"江汉区常宏里2号1幢三层","rawCategory":"托管服务","category":"unknown","officialStatus":"black","locationPrecision":"district","originalSerial":1},
  {"id":"jianghan-2026-06-16-black-2","entityName":"武汉市江汉区尖锋睿博培训学校有限公司","districtCode":"420103","sourceId":"jianghan-2026-06-16","address":"武汉市江汉区武汉市江汉区常青一路88号金色雅园C区8栋1层1室、2层1-2室、3室","rawCategory":"文化艺术","category":"arts","officialStatus":"black","locationPrecision":"district","originalSerial":2},
  {"id":"jiangan-2026-10-08-white-1","entityName":"武汉市江岸区多多趣知教育培训学校","districtCode":"420102","sourceId":"jiangan-2026-10-08","address":"武汉市江岸区车站街长青广场E座3楼5-3室","rawCategory":"学科类","category":"academic","officialStatus":"white","locationPrecision":"district","originalSerial":1},
  {"id":"jiangan-2026-10-08-white-2","entityName":"武汉市江岸区竞朗教育培训学校","districtCode":"420102","sourceId":"jiangan-2026-10-08","address":"武汉市江岸区黄孝河路66号颐和丽晶 B2栋1-2层6室","rawCategory":"学科类","category":"academic","officialStatus":"white","locationPrecision":"district","originalSerial":2},
  {"id":"jiangan-2026-10-08-white-3","entityName":"武汉市江岸区奥星科教培训中心","districtCode":"420102","sourceId":"jiangan-2026-10-08","address":"武汉市江岸区京汉大道1038号大智嘉园C栋1-2-10号","rawCategory":"学科类","category":"academic","officialStatus":"white","locationPrecision":"district","originalSerial":3},
  {"id":"jiangan-2026-10-08-white-4","entityName":"武汉市江岸区奥欣一阁文化教育培训学校","districtCode":"420102","sourceId":"jiangan-2026-10-08","address":"武汉市江岸区花桥村御才名仕3栋3层办公14-18号房，25号房","rawCategory":"学科类","category":"academic","officialStatus":"white","locationPrecision":"district","originalSerial":4},
  {"id":"jiangan-2026-10-08-white-5","entityName":"武汉市江岸区博才兴天下培训学校","districtCode":"420102","sourceId":"jiangan-2026-10-08","address":"武汉市江岸区花桥街花桥一村15号三楼","rawCategory":"学科类","category":"academic","officialStatus":"white","locationPrecision":"district","originalSerial":5},
  {"id":"jiangan-2026-10-08-white-6","entityName":"武汉市江岸区澳邦教育花桥培训学校","districtCode":"420102","sourceId":"jiangan-2026-10-08","address":"武汉市江岸区惠济一路17号御才名仕3号楼3-7、3-8商铺","rawCategory":"学科类","category":"academic","officialStatus":"white","locationPrecision":"district","originalSerial":6,"brandHint":"澳邦"},
  {"id":"jiangan-2026-10-08-white-7","entityName":"武汉市江岸区澳邦教育培训学校","districtCode":"420102","sourceId":"jiangan-2026-10-08","address":"武汉市江岸区永清路21号枫丹白鹭1-2层9号13、15号","rawCategory":"学科类","category":"academic","officialStatus":"white","locationPrecision":"district","originalSerial":7,"brandHint":"澳邦"},
  {"id":"jiangan-2026-10-08-white-8","entityName":"武汉市江岸区英普文化教育培训学校","districtCode":"420102","sourceId":"jiangan-2026-10-08","address":"武汉市江岸区黄兴路长青广场E座3层5-1，12，14，15室","rawCategory":"学科类","category":"academic","officialStatus":"white","locationPrecision":"district","originalSerial":8},
  {"id":"jiangan-2026-10-08-white-9","entityName":"武汉市江岸区三书文化教育培训学校","districtCode":"420102","sourceId":"jiangan-2026-10-08","address":"武汉市江岸区黄兴路长青广场E座3层7室、17室","rawCategory":"学科类","category":"academic","officialStatus":"white","locationPrecision":"district","originalSerial":9},
  {"id":"jiangan-2026-10-08-white-10","entityName":"武汉明心教育培训中心","districtCode":"420102","sourceId":"jiangan-2026-10-08","address":"武汉市江岸区中山大道1071号三阳新城C栋1号","rawCategory":"学科类","category":"academic","officialStatus":"white","locationPrecision":"district","originalSerial":10,"brandHint":"明心"},
  {"id":"jiangan-2026-10-08-white-11","entityName":"武汉市江岸区成长文化教育培训学校","districtCode":"420102","sourceId":"jiangan-2026-10-08","address":"武汉市江岸区光华路5号","rawCategory":"学科类","category":"academic","officialStatus":"white","locationPrecision":"district","originalSerial":11},
  {"id":"jiangan-2026-10-08-white-12","entityName":"武汉市江岸区乐其教育培训学校","districtCode":"420102","sourceId":"jiangan-2026-10-08","address":"武汉市江岸区解放公园路育才花园48-3号","rawCategory":"学科类","category":"academic","officialStatus":"white","locationPrecision":"district","originalSerial":12},
  {"id":"jiangan-2026-10-08-white-13","entityName":"武汉市江岸区开源教育培训学校","districtCode":"420102","sourceId":"jiangan-2026-10-08","address":"武汉市江岸区解放大道1330号二楼","rawCategory":"学科类","category":"academic","officialStatus":"white","locationPrecision":"district","originalSerial":13},
  {"id":"jiangan-2026-10-08-white-14","entityName":"武汉市江岸区快思文化教育培训学校","districtCode":"420102","sourceId":"jiangan-2026-10-08","address":"武汉市江岸区京汉大道1038号银泰大智嘉园C栋商铺2层（2/4/8/11号房）","rawCategory":"学科类","category":"academic","officialStatus":"white","locationPrecision":"district","originalSerial":14},
  {"id":"jiangan-2026-10-08-white-15","entityName":"武汉市江岸区融玺教育培训学校","districtCode":"420102","sourceId":"jiangan-2026-10-08","address":"武汉市江岸区花桥建设大道融玺公馆2号商业a、b,1、2号1-2楼1-5商业服务点","rawCategory":"学科类","category":"academic","officialStatus":"white","locationPrecision":"district","originalSerial":15},
  {"id":"jiangan-2026-10-08-white-16","entityName":"武汉市江岸区品御文化教育培训学校","districtCode":"420102","sourceId":"jiangan-2026-10-08","address":"武汉市江岸区百步亭花园怡和苑602栋1层6室116号","rawCategory":"学科类","category":"academic","officialStatus":"white","locationPrecision":"district","originalSerial":16},
  {"id":"jiangan-2026-10-08-white-17","entityName":"武汉市江岸区亲民教育花桥培训学校（原武汉市江汉区亲民文化教育培训学校有限公司花桥分公司）","districtCode":"420102","sourceId":"jiangan-2026-10-08","address":"武汉市江岸区解放公园路83号金色华府9栋1单元1-2层3室","rawCategory":"学科类","category":"academic","officialStatus":"white","locationPrecision":"district","originalSerial":17,"brandHint":"亲民"},
  {"id":"jiangan-2026-10-08-white-18","entityName":"武汉市江岸区少年志教育培训学校","districtCode":"420102","sourceId":"jiangan-2026-10-08","address":"武汉市江岸区黄孝河路30号天晖大厦2栋AB单元3层1室4号房","rawCategory":"学科类","category":"academic","officialStatus":"white","locationPrecision":"district","originalSerial":18,"brandHint":"少年志"},
  {"id":"jiangan-2026-10-08-white-19","entityName":"武汉市江岸区汉成外语培训学校","districtCode":"420102","sourceId":"jiangan-2026-10-08","address":"武汉市江岸区车站街长青广场E座3层13室(23、24)","rawCategory":"学科类","category":"academic","officialStatus":"white","locationPrecision":"district","originalSerial":19},
  {"id":"jiangan-2026-10-08-white-20","entityName":"武汉市江岸区学而思教育培训学校","districtCode":"420102","sourceId":"jiangan-2026-10-08","address":"武汉市江岸区胜利街230号金涛五福大厦5层办公1-6号","rawCategory":"学科类","category":"academic","officialStatus":"white","locationPrecision":"district","originalSerial":20,"brandHint":"学而思"},
  {"id":"jiangan-2026-10-08-white-21","entityName":"武汉市江岸区致远学校","districtCode":"420102","sourceId":"jiangan-2026-10-08","address":"武汉市江岸区洞庭街8号一楼东南侧","rawCategory":"学科类","category":"academic","officialStatus":"white","locationPrecision":"district","originalSerial":21},
  {"id":"jiangan-2026-10-08-white-22","entityName":"武汉市江岸区乐考文化教育培训学校有限公司（原乐穗）","districtCode":"420102","sourceId":"jiangan-2026-10-08","address":"武汉市江岸区解放大道1340号常阳·永清城3栋3单元2层商1","rawCategory":"学科类","category":"academic","officialStatus":"white","locationPrecision":"district","originalSerial":22},
  {"id":"jiangan-2026-10-08-white-23","entityName":"武汉市江岸区状元文化教育培训学校有限公司","districtCode":"420102","sourceId":"jiangan-2026-10-08","address":"武汉市江岸区解放大道1340号（常阳永清城）4栋1-2层商业3室","rawCategory":"学科类","category":"academic","officialStatus":"white","locationPrecision":"district","originalSerial":23},
  {"id":"jiangan-2026-10-08-white-24","entityName":"武汉市江岸区鹏图教育培训学校有限公司","districtCode":"420102","sourceId":"jiangan-2026-10-08","address":"武汉市江岸区汉黄路8号武汉上海创意产业园4栋/单元12层7-11号","rawCategory":"学科类","category":"academic","officialStatus":"white","locationPrecision":"district","originalSerial":24},
  {"id":"jiangan-2026-10-08-white-25","entityName":"武汉市江岸区乐之优学教育培训学校有限责任公司（原乐尚优学）","districtCode":"420102","sourceId":"jiangan-2026-10-08","address":"汉市江岸区京汉大道1183号武汉地铁8号线黄浦路站配套用房项目（3楼3附3-02）","rawCategory":"学科类","category":"academic","officialStatus":"white","locationPrecision":"district","originalSerial":25},
  {"id":"jiangan-2026-10-08-white-26","entityName":"武汉市江岸区天任教育培训学校有限公司","districtCode":"420102","sourceId":"jiangan-2026-10-08","address":"武汉市江岸区永清路17号2栋四层","rawCategory":"学科类","category":"academic","officialStatus":"white","locationPrecision":"district","originalSerial":26},
  {"id":"jiangan-2026-10-08-white-27","entityName":"武汉市江岸区鼎英教育培训学校有限公司","districtCode":"420102","sourceId":"jiangan-2026-10-08","address":"武汉市江岸区大智路与京汉大道交汇处京汉城市广场2栋二楼商铺19-25号","rawCategory":"学科类","category":"academic","officialStatus":"white","locationPrecision":"district","originalSerial":27},
  {"id":"jiangan-2026-10-08-white-28","entityName":"武汉市江岸区科翰智美教育培训学校","districtCode":"420102","sourceId":"jiangan-2026-10-08","address":"武汉市江岸区百步亭路与后湖大道交汇处华林广场F205-A","rawCategory":"学科类","category":"academic","officialStatus":"white","locationPrecision":"district","originalSerial":28},
  {"id":"jiangan-2026-10-08-white-29","entityName":"武汉市江岸区佰仕教育培训学校有限责任公司","districtCode":"420102","sourceId":"jiangan-2026-10-08","address":"武汉市江岸区京汉大道与公安路交汇处世纪城（中城国际）二期第3、4、5号楼2层商10号房、商11号房、商12号房","rawCategory":"学科类","category":"academic","officialStatus":"white","locationPrecision":"district","originalSerial":29},
  {"id":"jiangan-2026-10-08-white-30","entityName":"武汉市江岸区慧颖启思教育培训学校有限公司","districtCode":"420102","sourceId":"jiangan-2026-10-08","address":"解放公园路83号金色华府3栋1单元4房","rawCategory":"科技类","category":"technology","officialStatus":"white","locationPrecision":"district","originalSerial":30},
  {"id":"jiangan-2026-10-08-white-31","entityName":"武汉市江岸区晓禾教育培训学校有限公司","districtCode":"420102","sourceId":"jiangan-2026-10-08","address":"京汉大道匠心城T9A号楼3-01商铺","rawCategory":"科技类","category":"technology","officialStatus":"white","locationPrecision":"district","originalSerial":31,"brandHint":"晓禾"},
  {"id":"jiangan-2026-10-08-white-32","entityName":"武汉市江岸区成杰教育培训学校有限公司","districtCode":"420102","sourceId":"jiangan-2026-10-08","address":"中山大道1241号","rawCategory":"科技类","category":"technology","officialStatus":"white","locationPrecision":"district","originalSerial":32},
  {"id":"jiangan-2026-10-08-white-33","entityName":"武汉市江岸成才专修学校","districtCode":"420102","sourceId":"jiangan-2026-10-08","address":"中原大厦15楼","rawCategory":"科技类","category":"technology","officialStatus":"white","locationPrecision":"district","originalSerial":33}
];

export const DATA_QUALITY_NOTES = [
  "本版包含5个行政区官方公告和1个开发区管理范围公告中的146条结构化记录，不代表武汉市全部培训机构总量。",
  "146条记录的地址来自官方公告，但地图定位目前仅到行政区级聚合；没有把区中心冒充为实际校区坐标。",
  "白名单、灰名单、黑名单是对应公告发布时的官方分类，不等同于当前营业状态、教学质量或司法结论。",
  "同名品牌提示仅用于发现线索；没有完成市场主体、分公司与实际控制关系核验前，不合并为同一经营主体。",
  "武汉经开区名单按独立开发区管理范围记录，不等同于汉南区行政边界；逐校区核验行政归属前，不计入13个行政区的区级聚合。",
  "机构课程价格、招生范围、实际经营状态和家长评价未在本版补造，待独立核验后接入。"
] as const;
