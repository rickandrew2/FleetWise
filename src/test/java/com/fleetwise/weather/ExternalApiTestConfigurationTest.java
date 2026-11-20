package com.fleetwise.weather;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;

import static org.junit.jupiter.api.Assertions.assertInstanceOf;

@SpringBootTest
class ExternalApiTestConfigurationTest {

    @Autowired
    private WeatherApiClient weatherApiClient;

    @Test
    void replacesOpenMeteoClientWithTestStub() {
        assertInstanceOf(
                ExternalApiTestConfiguration.StubWeatherApiClient.class,
                weatherApiClient);
    }
}
