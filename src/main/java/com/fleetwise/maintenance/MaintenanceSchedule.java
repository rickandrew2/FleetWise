package com.fleetwise.maintenance;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import lombok.Getter;
import lombok.Setter;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

@Getter
@Setter
@Entity
@Table(name = "maintenance_schedules")
public class MaintenanceSchedule {

    private static final int DEFAULT_DUE_SOON_DAYS = 30;
    private static final BigDecimal DEFAULT_DUE_SOON_KM = new BigDecimal("1000.00");

    @Id
    private UUID id;

    @Column(name = "vehicle_id", nullable = false)
    private UUID vehicleId;

    @Column(name = "maintenance_code", nullable = false, length = 40)
    private String maintenanceCode;

    @Column(nullable = false, length = 120)
    private String title;

    @Column(name = "interval_days")
    private Integer intervalDays;

    @Column(name = "interval_km", precision = 10, scale = 2)
    private BigDecimal intervalKm;

    @Column(name = "next_due_date")
    private LocalDate nextDueDate;

    @Column(name = "next_due_odometer_km", precision = 10, scale = 2)
    private BigDecimal nextDueOdometerKm;

    @Column(name = "due_soon_days", nullable = false)
    private Integer dueSoonDays;

    @Column(name = "due_soon_km", nullable = false, precision = 10, scale = 2)
    private BigDecimal dueSoonKm;

    @Column(nullable = false)
    private Boolean active;

    @Version
    @Column(nullable = false)
    private Long version;

    @Column(name = "created_by", nullable = false)
    private UUID createdBy;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @PrePersist
    public void prePersist() {
        if (id == null) {
            id = UUID.randomUUID();
        }
        if (dueSoonDays == null) {
            dueSoonDays = DEFAULT_DUE_SOON_DAYS;
        }
        if (dueSoonKm == null) {
            dueSoonKm = DEFAULT_DUE_SOON_KM;
        }
        if (active == null) {
            active = true;
        }
        Instant now = Instant.now();
        if (createdAt == null) {
            createdAt = now;
        }
        if (updatedAt == null) {
            updatedAt = now;
        }
    }

    @PreUpdate
    public void preUpdate() {
        updatedAt = Instant.now();
    }
}
