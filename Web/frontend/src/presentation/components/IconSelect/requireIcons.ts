const icons: string[] = [];
const modules = import.meta.glob('../../../shared/assets/icons/svg/*.svg');
for (const path in modules) {
  const p = path.split('assets/icons/svg/')[1].split('.svg')[0];
  icons.push(p);
}
export default icons;
