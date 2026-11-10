import electricBus from '@/shared/gbos/vehicles/electric-bus.webp';
import electricBusThumb from '@/shared/gbos/vehicles/electric-bus-thumb.webp';
import minibus from '@/shared/gbos/vehicles/hydrogen-minibus.webp';
import minibusThumb from '@/shared/gbos/vehicles/hydrogen-minibus-thumb.webp';
import truck from '@/shared/gbos/vehicles/hydrogen-truck.webp';
import truckThumb from '@/shared/gbos/vehicles/hydrogen-truck-thumb.webp';
import hydrogenBus from '@/shared/gbos/vehicles/hydrogen-bus.webp';
import hydrogenBusThumb from '@/shared/gbos/vehicles/hydrogen-bus-thumb.webp';
import van from '@/shared/gbos/vehicles/electric-van.webp';
import vanThumb from '@/shared/gbos/vehicles/electric-van-thumb.webp';
import special from '@/shared/gbos/vehicles/special-vehicle.webp';
import specialThumb from '@/shared/gbos/vehicles/special-vehicle-thumb.webp';
import type { PublicVehicle } from '@/shared/gbos/vehicle-types';

export const vehicleSource = 'https://www.wisdommotor.com.hk/zh-HK/';
const imageUrl = (file: string) => `https://assets.wisdommotor.com.hk/website/img/wisdom-motor-photo-${file}.jpg`;

// Public product families observed on the official site, not connected fleet assets.
export const publicVehicles: readonly PublicVehicle[] = [
  {
    id: 'electric-bus',
    name: '纯电动巴士',
    english: 'PURE ELECTRIC BUS',
    category: 'bus',
    energy: '纯电动',
    headline: '让城市的每一次出发，更轻盈。',
    summary: '以电驱动连接城市日常，探索绿色公共出行。',
    story: '从日常通勤到城市客运，纯电动巴士为绿色出行提供一种选择。此页介绍官网展示的产品系列，具体车型配置需以正式产品资料为准。',
    tags: ['城市客运', '纯电动', '公共出行'],
    aliases: ['BEV', 'electric bus', '电巴', '公交'],
    image: electricBus,
    thumbnail: electricBusThumb,
    sourceImage: imageUrl('05.1791911850'),
    sourcePage: vehicleSource
  },
  {
    id: 'hydrogen-minibus',
    name: '氢动力小巴',
    english: 'HYDROGEN MINIBUS',
    category: 'bus',
    energy: '氢动力',
    headline: '小一点的车身，连接更多可能。',
    summary: '用氢动力，探索更灵活的商用客运。',
    story: '小巴是客运产品家族的一部分。这里以官网公开图片和分类展示氢动力方向，不将图片推断为特定座位数、续航或运营配置。',
    tags: ['小巴', '氢动力', '商用客运'],
    aliases: ['FCEV', 'hydrogen minibus', '小型客车'],
    image: minibus,
    thumbnail: minibusThumb,
    sourceImage: imageUrl('06.1791911047'),
    sourcePage: vehicleSource
  },
  {
    id: 'hydrogen-truck',
    name: '氢动力卡车',
    english: 'HYDROGEN TRUCK',
    category: 'commercial',
    energy: '氢动力',
    headline: '把绿色运输，带向更远的日常。',
    summary: '面向商用货运，探索氢动力运输路线。',
    story: '货运是商用车的重要应用方向。官网展示的氢动力卡车，为运输场景提供产品参考；载荷、动力和补能条件需按具体车型进一步确认。',
    tags: ['商用运输', '氢动力', '卡车'],
    aliases: ['FCEV', 'hydrogen truck', '货车', '重卡'],
    image: truck,
    thumbnail: truckThumb,
    sourceImage: imageUrl('07.1791911630'),
    sourcePage: vehicleSource
  },
  {
    id: 'hydrogen-bus',
    name: '氢动力巴士',
    english: 'HYDROGEN BUS',
    category: 'bus',
    energy: '氢动力',
    headline: '一座城市，多一种绿色选择。',
    summary: '为公共客运，展开氢动力出行的新视野。',
    story: '威驰腾官网展示了氢动力巴士方向。照片用于理解产品外观与客运场景，具体车身形式、乘员数与技术参数以对应产品资料为准。',
    tags: ['公共客运', '氢动力', '巴士'],
    aliases: ['FCEV', 'hydrogen bus', '双层巴士', '客车'],
    image: hydrogenBus,
    thumbnail: hydrogenBusThumb,
    sourceImage: imageUrl('08.1791911042'),
    sourcePage: vehicleSource
  },
  {
    id: 'electric-van',
    name: '纯电动物流车',
    english: 'ELECTRIC LOGISTICS VAN',
    category: 'commercial',
    energy: '纯电动',
    headline: '让每一次送达，都更从容。',
    summary: '以电驱动连接配送与城市物流场景。',
    story: '物流车连接货物与城市生活。官网的纯电动物流货车图片提供了产品方向参考，装载空间、车辆尺寸与续航需按具体型号确认。',
    tags: ['物流配送', '纯电动', '商用车'],
    aliases: ['BEV', 'electric van', '物流货车', '厢式车', '配送'],
    image: van,
    thumbnail: vanThumb,
    sourceImage: imageUrl('10.1791911964'),
    sourcePage: vehicleSource
  },
  {
    id: 'special-vehicle',
    name: '专用车辆',
    english: 'SPECIAL PURPOSE VEHICLE',
    category: 'commercial',
    energy: '以具体车型为准',
    headline: '为特别的任务，寻找合适的答案。',
    summary: '从专用作业场景出发，了解更多车辆可能。',
    story: '不同任务需要不同的车辆方案。此系列参考官网“特别用途车辆”分类；具体动力、自动驾驶能力及作业配置不从图片推断，需另行核实。',
    tags: ['专用场景', '作业运输', '专用车'],
    aliases: ['special vehicle', '特种车', '牵引车'],
    image: special,
    thumbnail: specialThumb,
    sourceImage: imageUrl('14.1791911724'),
    sourcePage: vehicleSource
  }
];
