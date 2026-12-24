export interface SceneVariant {
  id: string
  sceneID: string
  name: string
  parameters: { aspectRatio: '1:1' | '3:2' | '4:5' | '16:9'; lighting: string; background: string; framing: string }
  prompt: string
  input: string[]
  output: string[]
}
export interface SceneTemplate {
  id: string
  name: string
  category: string
  description: string
  recommends: string[]
  variants: SceneVariant[]
}
export interface CatalogSkill {
  id: string
  name: string
  kind: 'orchestrator' | 'skill'
  category: string
  summary: string
  input: string[]
  output: string[]
  capability: string[]
  dependencies: string[]
  processorID: string | null
  processorAvailable: boolean
  version: string
  source: string
}

const definitions = [
  ['white-background', '白底主图', '商品摄影', ['美妆', '家居', '数码']],
  ['lifestyle', '生活方式场景', '场景摄影', ['家居', '户外', '食品']],
  ['flat-lay', '平铺组合', '商品摄影', ['服饰', '配饰', '文具']],
  ['macro-detail', '材质微距', '细节摄影', ['美妆', '服饰', '珠宝']],
  ['campaign-banner', '营销横幅', '营销素材', ['全品类']],
  ['social-post', '社交媒体图', '营销素材', ['全品类']],
  ['ugc-review', 'UGC 体验分享', '社交内容', ['美妆', '食品', '家居']],
  ['model-wear', '真人上身展示', '服饰摄影', ['服饰', '配饰']],
  ['before-after', '使用前后对比', '转化素材', ['美妆', '清洁', '健康']],
  ['package-showcase', '包装组合展示', '商品摄影', ['食品', '美妆', '礼品']],
  ['benefit-infographic', '卖点信息图', '信息图', ['全品类']],
  ['creative-concept', '创意概念视觉', '创意摄影', ['全品类']],
  ['size-reference', '尺寸参照图', '信息图', ['家具', '数码', '家居']],
  ['multi-product', '多件组合套装', '商品摄影', ['套装', '食品', '家居']],
  ['livestream-stage', '直播间陈列', '营销素材', ['美妆', '食品', '家居']],
  ['virtual-try-on', '虚拟试穿', '服饰摄影', ['服饰', '眼镜', '配饰']],
  ['exploded-view', '结构拆解示意', '信息图', ['数码', '家居', '运动']],
  ['invisible-mannequin', '隐形人台', '服饰摄影', ['服饰']],
  ['multi-angle', '多角度产品组图', '商品摄影', ['数码', '家具', '家居']],
  ['editorial-cover', '杂志编辑风封面', '创意摄影', ['美妆', '服饰', '珠宝']],
  ['seasonal-gifting', '节日礼赠场景', '营销素材', ['礼品', '食品', '美妆']],
  ['premium-campaign', '高端品牌主视觉', '创意摄影', ['珠宝', '腕表', '美妆']],
  ['device-mockup', '设备界面样机', '数码展示', ['数码', '软件']],
  ['storefront', '店铺首屏视觉', '营销素材', ['全品类']],
  ['active-lifestyle', '运动活力场景', '场景摄影', ['运动', '户外', '服饰']]
] as const
const variantNames = ['清透自然光', '柔和棚拍', '高对比质感', '留白构图']
const ratios = ['1:1', '3:2', '4:5', '16:9'] as const
const lighting = ['柔和自然光', '大面积柔光箱', '侧逆光与深阴影', '漫反射均匀光']
const framing = ['居中完整展示', '左侧主体与右侧留白', '局部特写强调材质', '宽幅环境构图']

export const sceneTemplates: SceneTemplate[] = definitions.map(([id, name, category, recommends], index) => {
  const count = index < 13 ? 4 : 3
  return {
    id, name, category,
    description: `${name} · ${category}`,
    recommends: [...recommends],
    variants: Array.from({ length: count }, (_, variantIndex) => ({
      id: `${id}-style-${variantIndex + 1}`,
      sceneID: id,
      name: variantNames[variantIndex],
      parameters: {
        aspectRatio: ratios[(index + variantIndex) % ratios.length],
        lighting: lighting[variantIndex],
        background: variantIndex === 2 ? '品牌色深色渐变' : variantIndex === 3 ? '干净浅色留白' : '与品类协调的中性背景',
        framing: framing[variantIndex]
      },
      prompt: `为{{product}}制作${name}。保持商品形状、材质、配色、Logo 与标签文字一致；${framing[variantIndex]}，${lighting[variantIndex]}，${variantNames[variantIndex]}。不添加未经确认的认证、功效或包装文案。`,
      input: ['商品图片或文字描述', '品类与商品身份约束', '平台及画幅'],
      output: ['可编辑提示词草稿', '场景参数快照']
    }))
  }
})

export const catalogSkills: CatalogSkill[] = [
  { id: 'ecommerce-listing-suite', name: '电商套图编排', kind: 'orchestrator', category: '套图编排', summary: '组合多项独立技能，整理为可审阅的商品素材计划。', input: ['商品档案', '目标平台', '已选技能'], output: ['分步素材计划', '技能依赖图'], capability: ['计划编排', '商品身份约束传递'], dependencies: [], processorID: 'catalog.plan-preview', processorAvailable: true, version: '1.0.0', source: '独立目录声明' },
  { id: 'amazon-white-background', name: '亚马逊白底主图', kind: 'skill', category: '商品主图', summary: '描述符合商品目录白底展示意图的主图草稿。', input: ['商品图', '身份约束'], output: ['主图提示词', '画幅建议'], capability: ['商品保真', '白底构图'], dependencies: [], processorID: null, processorAvailable: false, version: '1.0.0', source: '独立目录声明' },
  { id: 'lifestyle-scene', name: '生活场景图', kind: 'skill', category: '场景摄影', summary: '将商品放入与品类和受众匹配的使用场景。', input: ['商品图', '受众', '场景'], output: ['场景提示词'], capability: ['场景构图', '商品保真'], dependencies: [], processorID: null, processorAvailable: false, version: '1.0.0', source: '独立目录声明' },
  { id: 'model-try-on', name: '真人试穿展示', kind: 'skill', category: '服饰摄影', summary: '为服饰及配饰规划真人上身展示镜头。', input: ['服饰商品图', '尺码和版型约束'], output: ['试穿提示词', '镜头建议'], capability: ['人物场景', '服饰外观约束'], dependencies: [], processorID: null, processorAvailable: false, version: '1.0.0', source: '独立目录声明' },
  { id: 'multi-angle-set', name: '多角度组图', kind: 'skill', category: '商品摄影', summary: '规划统一光线和背景下的多视角产品组图。', input: ['商品图', '目标角度'], output: ['角度清单', '提示词草稿'], capability: ['多镜头规划', '风格一致性'], dependencies: [], processorID: null, processorAvailable: false, version: '1.0.0', source: '独立目录声明' },
  { id: 'amazon-a-plus', name: '亚马逊 A+ 模块', kind: 'skill', category: '详情内容', summary: '将品牌卖点组织成可审阅的 A+ 内容模块。', input: ['品牌资料', '卖点', '平台约束'], output: ['模块顺序', '图文草稿'], capability: ['详情结构', '卖点层级'], dependencies: [], processorID: null, processorAvailable: false, version: '1.0.0', source: '独立目录声明' },
  { id: 'taobao-detail-long-image', name: '淘宝详情长图', kind: 'skill', category: '详情内容', summary: '规划长图章节、信息节奏和移动端阅读顺序。', input: ['商品档案', '卖点', '规格'], output: ['详情章节草稿', '画幅规划'], capability: ['长图结构', '移动阅读'], dependencies: [], processorID: null, processorAvailable: false, version: '1.0.0', source: '独立目录声明' },
  { id: 'selling-point-infographic', name: '卖点信息图', kind: 'skill', category: '信息图', summary: '把已确认卖点转成清晰的图文信息层级。', input: ['已确认卖点', '产品资料'], output: ['信息图文案草稿', '布局建议'], capability: ['信息层级', '图文布局'], dependencies: [], processorID: null, processorAvailable: false, version: '1.0.0', source: '独立目录声明' },
  { id: 'size-chart', name: '尺码表', kind: 'skill', category: '信息图', summary: '呈现用户提供的尺寸数据，不推断缺失数值。', input: ['已确认尺寸表'], output: ['尺码表布局草稿'], capability: ['表格呈现', '尺寸数据保真'], dependencies: [], processorID: null, processorAvailable: false, version: '1.0.0', source: '独立目录声明' },
  { id: 'sale-banner', name: '促销横幅', kind: 'skill', category: '营销素材', summary: '规划促销信息的留白、层级和横幅构图。', input: ['已批准促销文案', '品牌风格'], output: ['横幅提示词草稿'], capability: ['横幅构图', '文案留白'], dependencies: [], processorID: null, processorAvailable: false, version: '1.0.0', source: '独立目录声明' },
  { id: 'xiaohongshu-cover', name: '小红书封面', kind: 'skill', category: '社交内容', summary: '规划社交封面重点与安全文字区域。', input: ['主题', '商品图', '已批准标题'], output: ['封面提示词草稿'], capability: ['社交画幅', '封面层级'], dependencies: [], processorID: null, processorAvailable: false, version: '1.0.0', source: '独立目录声明' },
  { id: 'batch-background-swap', name: '批量换背景', kind: 'skill', category: '本地图片处理', summary: '声明批次替换背景需求；本版本没有已接入的背景替换处理器。', input: ['商品图', '目标背景'], output: ['待执行批次计划'], capability: ['批次背景规划'], dependencies: [], processorID: null, processorAvailable: false, version: '1.0.0', source: '独立目录声明' }
]

export const sceneVariantCount = sceneTemplates.reduce((total, scene) => total + scene.variants.length, 0)
export const catalogBaseline = { version: '2026.12.24', sourceCommit: 'fb502cca8d7bf06b8dd110be505986a24d4ebf0d', scenes: 25, variants: 88, skills: 12 }
