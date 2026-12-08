-- Offload 1 Hz original history minute payloads from MySQL BLOBs to COS object storage.
ALTER TABLE gb2_original_signal_minute MODIFY COLUMN payload MEDIUMBLOB NULL;
ALTER TABLE gb2_original_signal_minute ADD COLUMN cos_key VARCHAR(255) NULL;
ALTER TABLE gb2_original_signal_minute ADD COLUMN payload_sha256 CHAR(64) NULL;
