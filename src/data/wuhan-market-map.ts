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
  }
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
  { id:"qs-bojin", entityName:"武汉市青山区铂金教育培训学校有限公司", districtCode:"420107", sourceId:"qingshan-2026-03-23", address:"武汉市青山区13街坊一江璟城第一期A10号楼三层3-7号房", rawCategory:"学科类", category:"academic", officialStatus:"white", locationPrecision:"district", brandHint:"铂金教育" }
];

export const DATA_QUALITY_NOTES = [
  "本版仅包含3个行政区官方公告和1个开发区管理范围公告中的41条结构化机构记录，不代表武汉市全部培训机构总量。",
  "41条记录的地址来自官方公告，但地图定位目前仅到行政区级聚合；没有把区中心冒充为实际校区坐标。",
  "白名单、灰名单、黑名单是对应公告发布时的官方分类，不等同于当前营业状态、教学质量或司法结论。",
  "同名品牌提示仅用于发现线索；没有完成市场主体、分公司与实际控制关系核验前，不合并为同一经营主体。",
  "武汉经开区名单按独立开发区管理范围记录，不等同于汉南区行政边界；逐校区核验行政归属前，不计入13个行政区的区级聚合。",
  "机构课程价格、招生范围、实际经营状态和家长评价未在本版补造，待独立核验后接入。"
] as const;
