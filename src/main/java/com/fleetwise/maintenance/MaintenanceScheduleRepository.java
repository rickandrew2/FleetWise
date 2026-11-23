package com.fleetwise.maintenance;

import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface MaintenanceScheduleRepository extends JpaRepository<MaintenanceSchedule, UUID> {

    boolean existsByVehicleIdAndMaintenanceCodeIgnoreCase(UUID vehicleId, String maintenanceCode);

    @Lock(LockModeType.PESSIMISTIC_READ)
    @Query("select s from MaintenanceSchedule s where s.id = :id")
    Optional<MaintenanceSchedule> findByIdForAlertEvaluation(@Param("id") UUID id);

    @Query("""
            select s from MaintenanceSchedule s
            where (:vehicleId is null or s.vehicleId = :vehicleId)
              and (:active is null or s.active = :active)
            order by s.vehicleId, s.maintenanceCode
            """)
    List<MaintenanceSchedule> findFiltered(
            @Param("vehicleId") UUID vehicleId,
            @Param("active") Boolean active);

    @Query("""
            select s from MaintenanceSchedule s, Vehicle v
            where s.vehicleId = v.id
              and v.assignedDriverId = :driverId
              and (:vehicleId is null or s.vehicleId = :vehicleId)
              and (:active is null or s.active = :active)
            order by s.vehicleId, s.maintenanceCode
            """)
    List<MaintenanceSchedule> findFilteredForDriver(
            @Param("driverId") UUID driverId,
            @Param("vehicleId") UUID vehicleId,
            @Param("active") Boolean active);

    List<MaintenanceSchedule> findAllByVehicleIdAndActiveTrue(UUID vehicleId);

    List<MaintenanceSchedule> findAllByActiveTrue();

    @Query("select s.id from MaintenanceSchedule s where s.vehicleId = :vehicleId")
    List<UUID> findIdsByVehicleId(@Param("vehicleId") UUID vehicleId);
}
