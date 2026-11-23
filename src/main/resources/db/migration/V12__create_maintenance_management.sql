CREATE TABLE maintenance_schedules (
    id UUID PRIMARY KEY,
    vehicle_id UUID NOT NULL,
    maintenance_code VARCHAR(40) NOT NULL,
    title VARCHAR(120) NOT NULL,
    interval_days INTEGER,
    interval_km NUMERIC(10, 2),
    next_due_date DATE,
    next_due_odometer_km NUMERIC(10, 2),
    due_soon_days INTEGER NOT NULL DEFAULT 30,
    due_soon_km NUMERIC(10, 2) NOT NULL DEFAULT 1000.00,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    version BIGINT NOT NULL DEFAULT 0,
    created_by UUID NOT NULL,
    created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITHOUT TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_maintenance_schedules_vehicle
        FOREIGN KEY (vehicle_id) REFERENCES vehicles(id) ON DELETE RESTRICT,
    CONSTRAINT fk_maintenance_schedules_creator
        FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE RESTRICT,
    CONSTRAINT uq_maintenance_schedules_vehicle_code
        UNIQUE (vehicle_id, maintenance_code),
    CONSTRAINT chk_maintenance_schedules_code
        CHECK (maintenance_code = UPPER(TRIM(maintenance_code)) AND CHAR_LENGTH(maintenance_code) > 0),
    CONSTRAINT chk_maintenance_schedules_title
        CHECK (CHAR_LENGTH(TRIM(title)) > 0),
    CONSTRAINT chk_maintenance_schedules_recurrence
        CHECK ((interval_days IS NOT NULL AND interval_days > 0)
            OR (interval_km IS NOT NULL AND interval_km > 0)),
    CONSTRAINT chk_maintenance_schedules_date_dimension
        CHECK ((interval_days IS NULL AND next_due_date IS NULL)
            OR (interval_days IS NOT NULL AND interval_days > 0 AND next_due_date IS NOT NULL)),
    CONSTRAINT chk_maintenance_schedules_mileage_dimension
        CHECK ((interval_km IS NULL AND next_due_odometer_km IS NULL)
            OR (interval_km IS NOT NULL AND interval_km > 0
                AND next_due_odometer_km IS NOT NULL AND next_due_odometer_km >= 0)),
    CONSTRAINT chk_maintenance_schedules_due_soon_days
        CHECK (due_soon_days >= 0),
    CONSTRAINT chk_maintenance_schedules_due_soon_km
        CHECK (due_soon_km >= 0)
);

CREATE INDEX idx_maintenance_schedules_vehicle_active
    ON maintenance_schedules(vehicle_id, active);
CREATE INDEX idx_maintenance_schedules_active_due_date
    ON maintenance_schedules(active, next_due_date);
CREATE INDEX idx_maintenance_schedules_active_due_odometer
    ON maintenance_schedules(active, next_due_odometer_km);

CREATE TABLE maintenance_service_records (
    id UUID PRIMARY KEY,
    schedule_id UUID NOT NULL,
    service_date DATE NOT NULL,
    odometer_km NUMERIC(10, 2),
    service_cost NUMERIC(12, 2),
    provider VARCHAR(150),
    notes VARCHAR(2000),
    completed_by UUID NOT NULL,
    created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_maintenance_service_records_schedule
        FOREIGN KEY (schedule_id) REFERENCES maintenance_schedules(id) ON DELETE RESTRICT,
    CONSTRAINT fk_maintenance_service_records_completed_by
        FOREIGN KEY (completed_by) REFERENCES users(id) ON DELETE RESTRICT,
    CONSTRAINT uq_maintenance_service_records_schedule_date
        UNIQUE (schedule_id, service_date),
    CONSTRAINT chk_maintenance_service_records_odometer
        CHECK (odometer_km IS NULL OR odometer_km >= 0),
    CONSTRAINT chk_maintenance_service_records_cost
        CHECK (service_cost IS NULL OR service_cost >= 0)
);

CREATE INDEX idx_maintenance_service_records_schedule_date
    ON maintenance_service_records(schedule_id, service_date DESC);

ALTER TABLE alerts
    ADD COLUMN maintenance_schedule_id UUID;

ALTER TABLE alerts
    ADD COLUMN resolved_at TIMESTAMP WITHOUT TIME ZONE;

ALTER TABLE alerts
    ADD COLUMN deduplication_key VARCHAR(180);

ALTER TABLE alerts
    ADD CONSTRAINT fk_alerts_maintenance_schedule
        FOREIGN KEY (maintenance_schedule_id) REFERENCES maintenance_schedules(id) ON DELETE RESTRICT;

ALTER TABLE alerts
    ADD CONSTRAINT uq_alerts_deduplication_key UNIQUE (deduplication_key);

CREATE INDEX idx_alerts_maintenance_schedule_resolved
    ON alerts(maintenance_schedule_id, resolved_at);
