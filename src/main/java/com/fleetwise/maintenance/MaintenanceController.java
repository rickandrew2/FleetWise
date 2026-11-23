package com.fleetwise.maintenance;

import com.fleetwise.maintenance.dto.MaintenanceActivationRequest;
import com.fleetwise.maintenance.dto.MaintenanceCompletionRequest;
import com.fleetwise.maintenance.dto.MaintenanceCompletionResponse;
import com.fleetwise.maintenance.dto.MaintenanceScheduleCreateRequest;
import com.fleetwise.maintenance.dto.MaintenanceScheduleResponse;
import com.fleetwise.maintenance.dto.MaintenanceScheduleUpdateRequest;
import com.fleetwise.maintenance.dto.MaintenanceServiceRecordResponse;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/maintenance")
@RequiredArgsConstructor
public class MaintenanceController {

    private final MaintenanceService maintenanceService;

    @GetMapping("/schedules")
    @PreAuthorize("hasAnyRole('ADMIN','FLEET_MANAGER','DRIVER')")
    public List<MaintenanceScheduleResponse> listSchedules(
            Authentication authentication,
            @RequestParam(required = false) UUID vehicleId,
            @RequestParam(required = false) Boolean active) {
        return maintenanceService.listSchedules(authentication.getName(), vehicleId, active);
    }

    @GetMapping("/schedules/{id}")
    @PreAuthorize("hasAnyRole('ADMIN','FLEET_MANAGER','DRIVER')")
    public MaintenanceScheduleResponse getSchedule(Authentication authentication, @PathVariable UUID id) {
        return maintenanceService.getSchedule(authentication.getName(), id);
    }

    @GetMapping("/schedules/{id}/history")
    @PreAuthorize("hasAnyRole('ADMIN','FLEET_MANAGER','DRIVER')")
    public List<MaintenanceServiceRecordResponse> getHistory(Authentication authentication, @PathVariable UUID id) {
        return maintenanceService.getHistory(authentication.getName(), id);
    }

    @PostMapping("/schedules")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAnyRole('ADMIN','FLEET_MANAGER')")
    public MaintenanceScheduleResponse createSchedule(
            Authentication authentication,
            @Valid @RequestBody MaintenanceScheduleCreateRequest request) {
        return maintenanceService.createSchedule(authentication.getName(), request);
    }

    @PutMapping("/schedules/{id}")
    @PreAuthorize("hasAnyRole('ADMIN','FLEET_MANAGER')")
    public MaintenanceScheduleResponse updateSchedule(
            Authentication authentication,
            @PathVariable UUID id,
            @Valid @RequestBody MaintenanceScheduleUpdateRequest request) {
        return maintenanceService.updateSchedule(authentication.getName(), id, request);
    }

    @PutMapping("/schedules/{id}/activation")
    @PreAuthorize("hasAnyRole('ADMIN','FLEET_MANAGER')")
    public MaintenanceScheduleResponse setActive(
            Authentication authentication,
            @PathVariable UUID id,
            @Valid @RequestBody MaintenanceActivationRequest request) {
        return maintenanceService.setActive(authentication.getName(), id, request);
    }

    @PostMapping("/schedules/{id}/completions")
    @PreAuthorize("hasAnyRole('ADMIN','FLEET_MANAGER')")
    public MaintenanceCompletionResponse completeSchedule(
            Authentication authentication,
            @PathVariable UUID id,
            @Valid @RequestBody MaintenanceCompletionRequest request) {
        return maintenanceService.completeSchedule(authentication.getName(), id, request);
    }
}
