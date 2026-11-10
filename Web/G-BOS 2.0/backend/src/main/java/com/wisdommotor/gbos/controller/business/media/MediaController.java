package com.wisdommotor.gbos.controller.business.media;

import com.wisdommotor.gbos.service.business.media.MediaService;
import com.wisdommotor.gbos.service.business.support.RequestIdentity;

import cn.dev33.satoken.annotation.SaCheckPermission;

import com.wisdommotor.gbos.common.core.domain.R;
import com.wisdommotor.gbos.domain.business.support.bo.BusinessQueryBo;
import com.wisdommotor.gbos.domain.business.support.vo.BusinessPageVo;
import org.springframework.core.io.*;
import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Map;

/** 照片、录像、CAN及附件的传输边界，业务范围检查留在Service。 */
@RestController
@RequestMapping("/gbos2/media")
public class MediaController {
    /** 先完成资源授权，再由MVC视图流式压缩文件；每个缓冲文件不超过5MB。 */
    @GetMapping("/archive")
    @SaCheckPermission("gbos2:media:read")
    public ResponseEntity<
                    org.springframework.web.servlet.mvc.method.annotation.StreamingResponseBody>
            archive(@RequestParam java.util.List<String> ids) {
        var who = RequestIdentity.current();
        var files = service.prepareArchive(who, ids);
        org.springframework.web.servlet.mvc.method.annotation.StreamingResponseBody body =
                output -> {
                    try (var zip =
                            new java.util.zip.ZipOutputStream(output, StandardCharsets.UTF_8)) {
                        for (var file : files) {
                            String id = String.valueOf(file.get("id"));
                            var content = service.content(who, id);
                            zip.putNextEntry(
                                    new java.util.zip.ZipEntry(id + "-" + content.fileName()));
                            zip.write(content.bytes());
                            zip.closeEntry();
                        }
                    }
                };
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=gbos-files.zip")
                .contentType(MediaType.parseMediaType("application/zip"))
                .body(body);
    }

    private final MediaService service;

    /** 注入媒体业务服务。 */
    public MediaController(MediaService service) {
        this.service = service;
    }

    /** 按类型和时间查询媒体元信息。 */
    @PostMapping("/{kind}/query")
    @SaCheckPermission("gbos2:media:read")
    public R<BusinessPageVo> query(@PathVariable String kind, @RequestBody BusinessQueryBo query) {
        return R.ok(service.query(RequestIdentity.current(), kind, query));
    }

    /** 小文件上传与元数据原子保存；大录像由媒体网关按片段接入。 */
    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @SaCheckPermission("gbos2:media:write")
    public R<Map<String, Object>> upload(
            @RequestPart MultipartFile file,
            @RequestParam String kind,
            @RequestParam(defaultValue = "") String vehicleId,
            @RequestParam(required = false) Instant recordedAt)
            throws IOException {
        return R.ok(
                service.upload(
                        RequestIdentity.current(),
                        vehicleId,
                        kind,
                        file.getOriginalFilename() == null ? "upload" : file.getOriginalFilename(),
                        file.getContentType() == null
                                ? "application/octet-stream"
                                : file.getContentType(),
                        recordedAt,
                        file.getBytes(),
                        Map.of()));
    }

    /** 内容以Resource输出，使框架支持视频Range请求；不允许HTML附件内联执行。 */
    @GetMapping("/{id}/content")
    @SaCheckPermission("gbos2:media:read")
    public ResponseEntity<Resource> content(
            @PathVariable String id, @RequestParam(defaultValue = "false") boolean download) {
        var value = service.content(RequestIdentity.current(), id);
        boolean inline =
                !download
                        && java.util.Set.of(
                                        "image/png",
                                        "image/jpeg",
                                        "image/webp",
                                        "video/mp4",
                                        "video/webm",
                                        "video/ogg")
                                .contains(value.contentType());
        String disposition =
                (inline ? ContentDisposition.inline() : ContentDisposition.attachment())
                        .filename(value.fileName(), StandardCharsets.UTF_8)
                        .build()
                        .toString();
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, disposition)
                .header("X-Content-Type-Options", "nosniff")
                .contentType(MediaType.parseMediaType(value.contentType()))
                .body(new ByteArrayResource(value.bytes()));
    }
}
