package com.wisdommotor.gbos.service.business.media;

import com.wisdommotor.gbos.domain.business.media.vo.MediaContentVo;
import com.wisdommotor.gbos.domain.business.support.BusinessFault;
import com.wisdommotor.gbos.domain.business.support.vo.BusinessPageVo;
import com.wisdommotor.gbos.domain.business.telemetry.QueryWindow;
import com.wisdommotor.gbos.service.business.document.BusinessDocuments;
import com.wisdommotor.gbos.service.business.fleet.FleetService;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;

import com.wisdommotor.gbos.domain.business.support.bo.BusinessQueryBo;
import com.wisdommotor.gbos.mapper.business.media.MediaMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.security.*;
import java.time.*;
import java.util.*;

/** 照片、录像、CAN和附件的受控文件能力；没有实际文件时不返回虚构播放URL。 */
@Service
public class MediaService {
    private final MediaMapper mapper;
    private final FleetService fleet;
    private final BusinessDocuments documents;

    /** 元数据和内容由专用Mapper持久化，避免通用OSS接口放开业务范围。 */
    public MediaService(MediaMapper mapper, FleetService fleet, BusinessDocuments documents) {
        this.mapper = mapper;
        this.fleet = fleet;
        this.documents = documents;
    }

    /** 有界上传原子落库，来源文件名仅用于显示，不能成为磁盘路径。 */
    @Transactional
    public Map<String, Object> upload(
            RequestIdentity who,
            String vehicle,
            String kind,
            String name,
            String type,
            Instant at,
            byte[] bytes,
            Map<String, Object> metadata) {
        if (!Set.of("PHOTO", "VIDEO", "CAN", "ATTACHMENT").contains(kind))
            throw new BusinessFault("MEDIA_INVALID", "未知文件类型");
        if (bytes.length == 0 || bytes.length > 5 * 1024 * 1024)
            throw new BusinessFault("MEDIA_SIZE_INVALID", "每个文件须为1字节至5MB；大录像请通过媒体网关分片接入");
        if (vehicle != null && !vehicle.isBlank()) fleet.lockForReference(who, vehicle);
        else if (!kind.equals("ATTACHMENT"))
            throw new BusinessFault("FIELD_REQUIRED", "媒体或CAN文件必须关联车辆");
        String fileName = name.replace('\\', '/');
        fileName = fileName.substring(fileName.lastIndexOf('/') + 1);
        if (fileName.length() > 200) throw new BusinessFault("MEDIA_INVALID", "文件名最多200字");
        if (kind.equals("PHOTO") && !Set.of("image/png", "image/jpeg", "image/webp").contains(type))
            throw new BusinessFault("MEDIA_INVALID", "照片支持PNG、JPEG、WebP");
        String id = UUID.randomUUID().toString();
        mapper.insert(
                id,
                who.tenantId(),
                who.deptId(),
                who.userId(),
                vehicle,
                kind,
                fileName,
                type,
                at == null ? Instant.now() : at,
                bytes,
                checksum(bytes),
                documents.encode(metadata));
        return view(mapper.find(who.tenantId(), who.deptId(), id));
    }

    /** 页面查询不读取文件体，预览时单独请求受权限保护的内容。 */
    public BusinessPageVo query(RequestIdentity who, String kind, BusinessQueryBo query) {
        var window = QueryWindow.from(query.filters());
        var rows =
                mapper
                        .query(
                                who.tenantId(),
                                who.deptId(),
                                kind,
                                query.value("vehicleId"),
                                window.from(),
                                window.to(),
                                query.pageSize(),
                                query.offset())
                        .stream()
                        .map(this::view)
                        .toList();
        return new BusinessPageVo(
                rows,
                mapper.count(
                        who.tenantId(),
                        who.deptId(),
                        kind,
                        query.value("vehicleId"),
                        window.from(),
                        window.to()),
                query.page(),
                query.pageSize());
    }

    /** 下载与播放仅返回已存储的真实文件，缺失或越权统一404。 */
    public MediaContentVo content(RequestIdentity who, String id) {
        var row = require(who, id);
        return new MediaContentVo(
                String.valueOf(row.get("file_name")),
                String.valueOf(row.get("content_type")),
                mapper.content(who.tenantId(), who.deptId(), id));
    }

    /** 下载前一次授权并限制总量，文件体在流式输出时逐个读取，避免全批驻留内存。 */
    public List<Map<String, Object>> prepareArchive(RequestIdentity who, List<String> ids) {
        if (ids.isEmpty() || ids.size() > 50)
            throw new BusinessFault("MEDIA_SIZE_INVALID", "一次下载1至50个文件");
        var rows = ids.stream().distinct().map(id -> require(who, id)).toList();
        long size =
                rows.stream().mapToLong(row -> ((Number) row.get("byte_size")).longValue()).sum();
        if (size > 50L * 1024 * 1024)
            throw new BusinessFault("MEDIA_SIZE_INVALID", "批量下载总量最多50MB，请分批选择");
        return rows;
    }

    /** 范围校验不向外透露其他租户文件是否存在。 */
    private Map<String, Object> require(RequestIdentity who, String id) {
        var row = mapper.find(who.tenantId(), who.deptId(), id);
        if (row == null) throw new BusinessFault("RESOURCE_NOT_ACCESSIBLE", "文件不存在或不可访问");
        return row;
    }

    /** 内容摘要用于核对实际传输数据，不把文件名当幂等键。 */
    private String checksum(byte[] bytes) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (NoSuchAlgorithmException error) {
            throw new IllegalStateException("运行时缺少SHA-256", error);
        }
    }

    /** 输出照片/CAN/录像共用的字段和受控内容路径，不暴露存储细节。 */
    private Map<String, Object> view(Map<String, Object> row) {
        var result = documents.decode(String.valueOf(row.get("metadata_json")));
        result.put("_id", row.get("id"));
        result.put("vehicleId", row.get("vehicle_id"));
        result.put("文件名", row.get("file_name"));
        result.put("文件大小（字节）", row.get("byte_size"));
        result.put("文件类型", row.get("kind"));
        result.put("拍照时间", row.get("recorded_at"));
        result.put("开始时间", row.get("recorded_at"));
        result.put("上传状态", "已上传");
        result.put("上传进度", "100%");
        result.put("contentUrl", "/gbos2/media/" + row.get("id") + "/content");
        return result;
    }
}
