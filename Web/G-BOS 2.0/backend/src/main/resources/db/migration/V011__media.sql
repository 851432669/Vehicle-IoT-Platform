CREATE TABLE gb2_media (
 id varchar(36) PRIMARY KEY, tenant_id varchar(20) NOT NULL, dept_id bigint NOT NULL, user_id bigint NOT NULL,
 vehicle_id varchar(36) NULL, kind varchar(24) NOT NULL, file_name varchar(200) NOT NULL,
 content_type varchar(128) NOT NULL, recorded_at timestamp(6) NOT NULL, byte_size bigint NOT NULL,
 checksum varchar(64) NOT NULL, metadata_json longtext NOT NULL,
 INDEX ix_media_query(tenant_id,dept_id,kind,recorded_at,id), INDEX ix_media_vehicle(tenant_id,vehicle_id)
);
CREATE TABLE gb2_media_content (media_id varchar(36) PRIMARY KEY, content longblob NOT NULL);
