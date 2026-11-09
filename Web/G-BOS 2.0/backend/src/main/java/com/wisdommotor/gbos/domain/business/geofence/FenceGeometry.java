package com.wisdommotor.gbos.domain.business.geofence;

import java.util.List;

/** 无状态围栏几何算法；屏幕坐标与WGS84必须显式区分，不能把缓存地图像素当经纬度。 */
public final class FenceGeometry {
    /** 二维点由声明的坐标系解释。 */
    public record Point(double x, double y) {}

    /** 工具类不持有全局状态。 */
    private FenceGeometry() {}

    /** 圆、矩形、多边形与线路走廊分别按实际几何规则判断命中。 */
    public static boolean contains(
            String kind, List<Point> points, Point position, double tolerance, boolean geographic) {
        Point first = points.getFirst();
        if (kind.equals("圆形"))
            return distance(first, position, geographic)
                    <= distance(first, points.get(1), geographic);
        if (kind.equals("矩形")) {
            Point last = points.get(1);
            return position.x() >= Math.min(first.x(), last.x())
                    && position.x() <= Math.max(first.x(), last.x())
                    && position.y() >= Math.min(first.y(), last.y())
                    && position.y() <= Math.max(first.y(), last.y());
        }
        if (kind.equals("线路")) {
            for (int i = 1; i < points.size(); i++)
                if (segmentDistance(points.get(i - 1), points.get(i), position, geographic)
                        <= tolerance) return true;
            return false;
        }
        boolean inside = false;
        for (int i = 0, j = points.size() - 1; i < points.size(); j = i++) {
            Point a = points.get(i), b = points.get(j);
            if (segmentDistance(a, b, position, geographic) < 0.001) return true;
            if ((a.y() > position.y()) != (b.y() > position.y())
                    && position.x()
                            < (b.x() - a.x()) * (position.y() - a.y()) / (b.y() - a.y()) + a.x())
                inside = !inside;
        }
        return inside;
    }

    /** WGS84采用球面距离（米），绘图坐标按像素距离计算。 */
    public static double distance(Point a, Point b, boolean geographic) {
        if (!geographic) return Math.hypot(a.x() - b.x(), a.y() - b.y());
        double lat = Math.toRadians(b.y() - a.y()), lon = Math.toRadians(b.x() - a.x());
        double value =
                Math.pow(Math.sin(lat / 2), 2)
                        + Math.cos(Math.toRadians(a.y()))
                                * Math.cos(Math.toRadians(b.y()))
                                * Math.pow(Math.sin(lon / 2), 2);
        return 6371008.8 * 2 * Math.atan2(Math.sqrt(value), Math.sqrt(Math.max(0, 1 - value)));
    }

    /** 线路走廊使用局部等距投影求点到线段距离，允许任意数量路径节点。 */
    private static double segmentDistance(Point a, Point b, Point p, boolean geographic) {
        double scaleX = geographic ? 111195 * Math.cos(Math.toRadians(p.y())) : 1,
                scaleY = geographic ? 111195 : 1;
        double ax = (a.x() - p.x()) * scaleX,
                ay = (a.y() - p.y()) * scaleY,
                bx = (b.x() - p.x()) * scaleX,
                by = (b.y() - p.y()) * scaleY;
        double dx = bx - ax, dy = by - ay, length = dx * dx + dy * dy;
        double t = length == 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / length));
        return Math.hypot(ax + t * dx, ay + t * dy);
    }
}
