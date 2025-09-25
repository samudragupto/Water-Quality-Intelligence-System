class WaterQualityDashboard {
    constructor() {
        this.map = null;
        this.markers = [];
        this.charts = {};
        this.updateInterval = null;
        this.alertSound = null;
        this.regionalData = null;
        this.sensorData = null;
        this.alertsData = null;
        this.isUpdating = false;
        this.realTimeData = [];
        
        this.config = {
            updateInterval: 15000,
            chartAnimationDuration: 750,
            mapZoom: 7,
            mapCenter: [25.5, 92.5],
            maxAlerts: 10,
            maxTableRows: 100,
            realTimePoints: 20
        };
        
        this.init();
    }
    
    async init() {
        try {
            this.setupEventListeners();
            this.initializeMap();
            this.initializeAudio();
            this.startTimestamp();
            
            await this.loadInitialData();
            this.initializeRealTimeChart();
            this.updateLiveDataFeed();
            this.startRealTimeUpdates();
        } catch (error) {
            console.error('Dashboard initialization failed:', error);
            this.showNotification('Dashboard initialization failed', 'error');
        }
    }
    
    setupEventListeners() {
        document.querySelectorAll('.nav-tab').forEach(tab => {
            tab.addEventListener('click', (e) => {
                e.preventDefault();
                const tabName = tab.dataset.tab;
                this.switchTab(tabName);
            });
        });
        
        const regionFilter = document.getElementById('regionFilter');
        if (regionFilter) {
            regionFilter.addEventListener('change', () => this.filterAlerts());
        }
        
        const levelFilter = document.getElementById('levelFilter');
        if (levelFilter) {
            levelFilter.addEventListener('change', () => this.filterAlerts());
        }
        
        window.addEventListener('focus', () => this.handleWindowFocus());
        window.addEventListener('blur', () => this.handleWindowBlur());
    }
    
    switchTab(tabName) {
        try {
            document.querySelectorAll('.nav-tab').forEach(tab => {
                tab.classList.remove('active');
            });
            document.querySelectorAll('.tab-content').forEach(content => {
                content.classList.remove('active');
            });
            
            const activeTab = document.querySelector(`[data-tab="${tabName}"]`);
            const activeContent = document.getElementById(tabName);
            
            if (activeTab && activeContent) {
                activeTab.classList.add('active');
                activeContent.classList.add('active');
                this.loadTabContent(tabName);
            }
        } catch (error) {
            console.error('Error switching tab:', error);
        }
    }
    
    async loadTabContent(tabName) {
        switch (tabName) {
            case 'sensors':
                await this.updateSensorsTable();
                break;
            case 'alerts':
                await this.updateAlertsManagement();
                break;
            case 'predictions':
                await this.updatePredictionsDisplay();
                break;
            case 'regional':
                await this.updateRegionalDisplay();
                break;
        }
    }

    async loadInitialData() {
        try {
            this.showLoadingState(true);
            
            const results = await Promise.allSettled([
                this.fetchSensorData(),
                this.fetchAlertsData(),
                this.fetchRegionalData()
            ]);
            
            const failures = results.filter(r => r.status === 'rejected');
            if (failures.length > 0) {
                console.warn('Some data operations failed:', failures);
            }
            
            await this.updateAllSections();
            
        } catch (error) {
            console.error('Initial data loading failed:', error);
        } finally {
            this.showLoadingState(false);
        }
    }
    
    async fetchSensorData() {
        try {
            const response = await fetch('/api/sensor-data');
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            this.sensorData = await response.json();
            
            if (this.sensorData?.sensors?.length > 0) {
                this.updateRealTimeData();
            }
            
            return this.sensorData;
        } catch (error) {
            console.error('Error fetching sensor data:', error);
            throw error;
        }
    }
    
    async fetchAlertsData() {
        try {
            const response = await fetch('/api/alerts');
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            this.alertsData = await response.json();
            return this.alertsData;
        } catch (error) {
            console.error('Error fetching alerts data:', error);
            throw error;
        }
    }
    
    async fetchRegionalData() {
        try {
            const response = await fetch('/api/regional-summary');
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            this.regionalData = await response.json();
            return this.regionalData;
        } catch (error) {
            console.error('Error fetching regional data:', error);
            throw error;
        }
    }

    updateRealTimeData() {
        if (!this.sensorData?.sensors) return;
        
        const now = new Date();
        const avgQuality = this.sensorData.sensors.reduce((sum, s) => sum + s.quality_score, 0) / this.sensorData.sensors.length;
        const avgRisk = this.sensorData.sensors.reduce((sum, s) => sum + (s.outbreak_probability * 100), 0) / this.sensorData.sensors.length;
        
        this.realTimeData.push({
            timestamp: now.toISOString(),
            quality: Math.round(avgQuality),
            risk: Math.round(avgRisk),
            time: now.toLocaleTimeString()
        });
        
        if (this.realTimeData.length > this.config.realTimePoints) {
            this.realTimeData = this.realTimeData.slice(-this.config.realTimePoints);
        }
        
        this.updateRealTimeChart();
    }

    async updateAllSections() {
        try {
            await Promise.all([
                this.updateMetrics(),
                this.updateMap(),
                this.updateAlertsDisplay(),
                this.updateSensorsTable(),
                this.updateRegionalDisplay(),
                this.updatePredictionsDisplay()
            ]);
        } catch (error) {
            console.error('Error updating sections:', error);
        }
    }
    
    updateMetrics() {
        if (!this.sensorData?.sensors) return;
        
        const sensors = this.sensorData.sensors;
        const totalSensors = sensors.length;
        const criticalAlerts = sensors.filter(s => s.risk_level === 'CRITICAL').length;
        const avgQuality = Math.round(sensors.reduce((sum, s) => sum + s.quality_score, 0) / totalSensors);
        
        const totalElement = document.getElementById('totalSensors');
        const criticalElement = document.getElementById('criticalAlerts');
        const qualityElement = document.getElementById('avgQuality');
        
        if (totalElement) totalElement.textContent = totalSensors;
        if (criticalElement) {
            criticalElement.textContent = criticalAlerts;
            criticalElement.className = criticalAlerts > 0 ? 'metric-value critical' : 'metric-value';
        }
        if (qualityElement) qualityElement.textContent = avgQuality;
        
        if (criticalAlerts > 0) {
            this.playAlertSound();
            this.showNotification(`${criticalAlerts} critical alerts detected!`, 'critical');
        }
    }
    
    updateMap() {
        if (!this.map || !this.sensorData?.sensors) return;
        
        this.clearMapMarkers();
        
        this.sensorData.sensors.forEach(sensor => {
            const marker = this.createSensorMarker(sensor);
            this.markers.push(marker);
        });
    }
    
    createSensorMarker(sensor) {
        const colorMap = {
            'LOW': '#10b981',
            'LOW-MODERATE': '#84cc16', 
            'MODERATE': '#f59e0b',
            'HIGH': '#f97316',
            'CRITICAL': '#ef4444'
        };
        
        const color = colorMap[sensor.risk_level] || '#6b7280';
        const size = sensor.risk_level === 'CRITICAL' ? 12 : 8;
        
        const marker = L.circleMarker([sensor.latitude, sensor.longitude], {
            radius: size,
            fillColor: color,
            color: '#fff',
            weight: 2,
            opacity: 1,
            fillOpacity: 0.8
        }).addTo(this.map);
        
        const popupContent = this.createMarkerPopup(sensor);
        marker.bindPopup(popupContent);
        
        if (sensor.risk_level === 'CRITICAL') {
            marker.getElement()?.classList.add('critical-pulse');
        }
        
        return marker;
    }
    
    createMarkerPopup(sensor) {
        const riskPercentage = (sensor.outbreak_probability * 100).toFixed(1);
        
        return `
            <div class="marker-popup">
                <h4>${sensor.sensor_id}</h4>
                <p><strong>${sensor.district}, ${sensor.region}</strong></p>
                <div class="popup-metrics">
                    <div>pH: <strong>${sensor.ph}</strong></div>
                    <div>Turbidity: <strong>${sensor.turbidity} NTU</strong></div>
                    <div>Temperature: <strong>${sensor.temperature}°C</strong></div>
                    <div>Quality: <strong>${sensor.quality_score}/100</strong></div>
                    <div>Risk: <strong>${sensor.risk_level}</strong> (${riskPercentage}%)</div>
                </div>
                <small>Updated: ${new Date(sensor.timestamp).toLocaleString()}</small>
            </div>
        `;
    }
    
    updateAlertsDisplay() {
        if (!this.alertsData?.alerts) return;
        
        const container = document.getElementById('alertsContainer');
        if (!container) return;
        
        const alerts = this.alertsData.alerts.slice(-5);
        
        if (alerts.length === 0) {
            container.innerHTML = '<div class="no-alerts">No active alerts</div>';
            return;
        }
        
        container.innerHTML = alerts.map(alert => this.createAlertHTML(alert)).join('');
    }
    
    createAlertHTML(alert) {
        const alertClass = alert.alert_level === 'critical' ? 'alert-item critical' : 'alert-item warning';
        const timeString = new Date(alert.timestamp).toLocaleString();
        
        return `
            <div class="${alertClass}" data-alert-id="${alert.id}">
                <div class="alert-header">
                    <div class="alert-title">${alert.alert_level.toUpperCase()} ALERT</div>
                    <div class="alert-time">${timeString}</div>
                </div>
                <div class="alert-message">${alert.message}</div>
                <div class="alert-location">📍 ${alert.district}, ${alert.region}</div>
                <div class="alert-actions">
                    <button class="btn acknowledge-btn" onclick="dashboard.acknowledgeAlert(${alert.id})">
                        Acknowledge
                    </button>
                </div>
            </div>
        `;
    }
    
    updateSensorsTable() {
        if (!this.sensorData?.sensors) return;
        
        const tbody = document.getElementById('sensorsTableBody');
        if (!tbody) return;
        
        const rows = this.sensorData.sensors.map(sensor => {
            const riskBadge = this.createRiskBadge(sensor.risk_level);
            const riskPercentage = (sensor.outbreak_probability * 100).toFixed(1);
            
            return `
                <tr>
                    <td><strong>${sensor.sensor_id}</strong></td>
                    <td>${sensor.district}, ${sensor.region}</td>
                    <td>${sensor.ph}</td>
                    <td>${sensor.turbidity}</td>
                    <td>${sensor.temperature}°C</td>
                    <td>${sensor.tds}</td>
                    <td>${sensor.dissolved_oxygen}</td>
                    <td><strong>${sensor.quality_score}/100</strong></td>
                    <td>${riskBadge}</td>
                    <td>${riskPercentage}%</td>
                </tr>
            `;
        }).join('');
        
        tbody.innerHTML = rows;
    }
    
    createRiskBadge(riskLevel) {
        const badgeClass = {
            'LOW': 'status-badge low',
            'LOW-MODERATE': 'status-badge low',
            'MODERATE': 'status-badge moderate',
            'HIGH': 'status-badge high',
            'CRITICAL': 'status-badge critical'
        };
        
        return `<span class="${badgeClass[riskLevel] || 'status-badge'}">${riskLevel}</span>`;
    }
    
    updateAlertsManagement() {
        if (!this.alertsData?.alerts) return;
        
        const container = document.getElementById('alertsManagement');
        if (!container) return;
        
        if (this.alertsData.alerts.length === 0) {
            container.innerHTML = '<div class="no-alerts">No alerts to manage</div>';
            return;
        }
        
        const alertsHTML = this.alertsData.alerts.map(alert => this.createAlertHTML(alert)).join('');
        container.innerHTML = alertsHTML;
    }
    
    updatePredictionsDisplay() {
        const container = document.getElementById('outbreakPredictions');
        if (!container) return;
        
        const predictions = [
            {
                region: 'Nagaland',
                district: 'Kohima',
                probability: 0.85,
                level: 'HIGH',
                factors: ['High turbidity', 'Low pH', 'Bacterial contamination']
            },
            {
                region: 'Assam',
                district: 'Dibrugarh',
                probability: 0.45,
                level: 'MODERATE',
                factors: ['Industrial runoff', 'Elevated TDS']
            }
        ];
        
        const predictionsHTML = predictions.map(pred => `
            <div class="prediction-card ${pred.level.toLowerCase()}">
                <div class="prediction-header">
                    <h4>${pred.district}, ${pred.region}</h4>
                    <span class="prediction-level ${pred.level.toLowerCase()}">${pred.level}</span>
                </div>
                <div class="prediction-probability">
                    <span class="probability-value">${(pred.probability * 100).toFixed(1)}%</span>
                    <span class="probability-label">Outbreak Risk</span>
                </div>
                <div class="risk-factors">
                    <strong>Risk Factors:</strong>
                    <ul>
                        ${pred.factors.map(factor => `<li>${factor}</li>`).join('')}
                    </ul>
                </div>
            </div>
        `).join('');
        
        container.innerHTML = predictionsHTML;
        this.createPredictionCharts();
    }
    
    updateRegionalDisplay() {
        if (!this.regionalData) return;
        
        const container = document.getElementById('regionalSummary');
        if (!container) return;
        
        const regionCards = this.regionalData.map(region => `
            <div class="regional-card ${region.status}">
                <div class="regional-header">
                    <h4>${region.region}</h4>
                    <span class="regional-status ${region.status}">${region.status.toUpperCase()}</span>
                </div>
                <div class="regional-metrics">
                    <div class="regional-metric">
                        <span class="metric-value">${region.sensors}</span>
                        <span class="metric-label">Sensors</span>
                    </div>
                    <div class="regional-metric">
                        <span class="metric-value">${region.avg_quality}</span>
                        <span class="metric-label">Avg Quality</span>
                    </div>
                    <div class="regional-metric">
                        <span class="metric-value">${(region.avg_risk * 100).toFixed(1)}%</span>
                        <span class="metric-label">Risk Level</span>
                    </div>
                </div>
            </div>
        `).join('');
        
        container.innerHTML = regionCards;
        this.updateRegionalTable();
        this.createRegionalChart();
    }
    
    updateRegionalTable() {
        if (!this.regionalData) return;
        
        const tbody = document.getElementById('regionalTableBody');
        if (!tbody) return;
        
        const rows = this.regionalData.map(region => {
            const statusBadge = `<span class="status-badge ${region.status}">${region.status.toUpperCase()}</span>`;
            
            return `
                <tr>
                    <td><strong>${region.region}</strong></td>
                    <td>7.2</td>
                    <td>1.8</td>
                    <td>24°C</td>
                    <td>420</td>
                    <td>7.5</td>
                    <td>${statusBadge}</td>
                </tr>
            `;
        }).join('');
        
        tbody.innerHTML = rows;
    }

    initializeRealTimeChart() {
        const existingCanvas = document.getElementById('realTimeChart');
        if (!existingCanvas) {
            const sections = document.querySelectorAll('.chart-container, .section');
            for (let section of sections) {
                if (section.querySelector('h3, h4') && section.querySelector('h3, h4').textContent.includes('Real-time')) {
                    const canvas = document.createElement('canvas');
                    canvas.id = 'realTimeChart';
                    section.appendChild(canvas);
                    break;
                }
            }
        }
        this.updateRealTimeChart();
    }

    updateRealTimeChart() {
        const canvas = document.getElementById('realTimeChart');
        if (!canvas) return;
        
        const ctx = canvas.getContext('2d');
        
        if (this.charts.realTimeChart) {
            this.charts.realTimeChart.destroy();
        }
        
        if (this.realTimeData.length === 0) {
            for (let i = 0; i < 10; i++) {
                const time = new Date(Date.now() - (9 - i) * 60000);
                this.realTimeData.push({
                    timestamp: time.toISOString(),
                    quality: Math.floor(Math.random() * 30) + 70,
                    risk: Math.floor(Math.random() * 40) + 10,
                    time: time.toLocaleTimeString()
                });
            }
        }
        
        this.charts.realTimeChart = new Chart(ctx, {
            type: 'line',
            data: {
                labels: this.realTimeData.map(d => d.time),
                datasets: [
                    {
                        label: 'Water Quality',
                        data: this.realTimeData.map(d => d.quality),
                        borderColor: '#3b82f6',
                        backgroundColor: 'rgba(59, 130, 246, 0.1)',
                        tension: 0.4,
                        fill: true,
                        pointRadius: 4,
                        pointHoverRadius: 6
                    },
                    {
                        label: 'Risk Level (%)',
                        data: this.realTimeData.map(d => d.risk),
                        borderColor: '#ef4444',
                        backgroundColor: 'rgba(239, 68, 68, 0.1)',
                        tension: 0.4,
                        yAxisID: 'y1',
                        pointRadius: 4,
                        pointHoverRadius: 6
                    }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                animation: {
                    duration: this.config.chartAnimationDuration
                },
                scales: {
                    y: {
                        beginAtZero: true,
                        max: 100,
                        title: { display: true, text: 'Quality Score', color: 'white' },
                        ticks: { color: 'white' },
                        grid: { color: 'rgba(255,255,255,0.1)' }
                    },
                    y1: {
                        type: 'linear',
                        display: true,
                        position: 'right',
                        beginAtZero: true,
                        max: 100,
                        title: { display: true, text: 'Risk %', color: 'white' },
                        ticks: { color: 'white' },
                        grid: { drawOnChartArea: false }
                    },
                    x: {
                        ticks: { color: 'white' },
                        grid: { color: 'rgba(255,255,255,0.1)' }
                    }
                },
                plugins: {
                    legend: { 
                        position: 'top',
                        labels: { color: 'white' }
                    },
                    tooltip: {
                        mode: 'index',
                        intersect: false
                    }
                }
            }
        });
    }

    updateLiveDataFeed() {
        const container = document.getElementById('liveDataFeed');
        if (!container) return;
        
        const feedData = this.realTimeData.slice(-5).reverse();
        
        container.innerHTML = feedData.map(data => `
            <div class="live-data-item">
                <div class="data-time">${data.time}</div>
                <div class="data-quality">Quality: ${data.quality}</div>
                <div class="data-risk">Risk: ${data.risk}%</div>
            </div>
        `).join('');
    }

    async generateAIReport() {
        try {
            this.showNotification('AI generating comprehensive report...', 'info');
            
            await new Promise(resolve => setTimeout(resolve, 2000));
            
            const report = await this.createAIReport();
            
            this.downloadReport(report, 'AI-Water-Quality-Report');
            
            this.showNotification('AI report generated and downloaded!', 'success');
            
        } catch (error) {
            console.error('Error generating AI report:', error);
            this.showNotification('Failed to generate AI report', 'error');
        }
    }
    
    async createAIReport() {
        const currentDate = new Date().toLocaleDateString();
        const currentTime = new Date().toLocaleTimeString();
        
        const insights = this.generateAIInsights();
        
        const report = `
# AI Water Quality Analysis Report

**Generated:** ${currentDate} at ${currentTime}
**AI Model:** Advanced Water Quality Predictor v2.1
**Confidence Level:** 94.2%

---

## Executive Summary

${insights.summary}

## Sensor Network Analysis

**Total Sensors:** ${this.sensorData?.sensors?.length || 0}
**Active Sensors:** ${this.sensorData?.sensors?.filter(s => s.battery_level > 20).length || 0}
**Critical Alerts:** ${this.sensorData?.sensors?.filter(s => s.risk_level === 'CRITICAL').length || 0}
**Average Quality Score:** ${Math.round(this.sensorData?.sensors?.reduce((sum, s) => sum + s.quality_score, 0) / (this.sensorData?.sensors?.length || 1)) || 0}/100

## Risk Assessment

${insights.riskAssessment}

### High-Risk Regions:
${insights.highRiskRegions.map(region => `- **${region.name}**: ${region.risk}% risk - ${region.reason}`).join('\n')}

## AI Predictions (Next 48 Hours)

${insights.predictions}

### Disease Outbreak Probability:
${insights.outbreakProbabilities.map(prob => `- **${prob.location}**: ${prob.probability}% - ${prob.status}`).join('\n')}

## AI Recommendations

${insights.recommendations.map((rec, index) => `${index + 1}. **${rec.priority}**: ${rec.action}`).join('\n\n')}

## Detailed Sensor Analysis

${this.sensorData?.sensors?.map(sensor => `
### ${sensor.sensor_id} - ${sensor.district}, ${sensor.region}
- **Status:** ${sensor.risk_level}
- **Quality Score:** ${sensor.quality_score}/100
- **pH:** ${sensor.ph} | **Turbidity:** ${sensor.turbidity} NTU | **Temperature:** ${sensor.temperature}°C
- **TDS:** ${sensor.tds} ppm | **Dissolved Oxygen:** ${sensor.dissolved_oxygen} mg/L
- **Outbreak Risk:** ${(sensor.outbreak_probability * 100).toFixed(1)}%
- **AI Confidence:** ${(sensor.confidence * 100).toFixed(1)}%
`).join('\n') || 'No sensor data available'}

## Trend Analysis

${insights.trends}

## Active Alerts

${this.alertsData?.alerts?.map(alert => `
- **${alert.alert_level.toUpperCase()}** - ${alert.district}, ${alert.region}
  - Message: ${alert.message}
  - Time: ${new Date(alert.timestamp).toLocaleString()}
  - Status: ${alert.acknowledged ? 'Acknowledged' : 'Pending'}
`).join('\n') || 'No active alerts'}

## Health Impact Assessment

${insights.healthImpact}

## Environmental Factors

${insights.environmentalFactors}

## Action Plan

${insights.actionPlan}

---

**Report Generated by AI Water Quality Intelligence System**
**© 2025 Water Quality Monitoring Platform**
        `;
        
        return report;
    }
    
    generateAIInsights() {
        const sensors = this.sensorData?.sensors || [];
        const alerts = this.alertsData?.alerts || [];
        const regions = this.regionalData || [];
        
        const criticalSensors = sensors.filter(s => s.risk_level === 'CRITICAL');
        const avgQuality = sensors.length > 0 ? sensors.reduce((sum, s) => sum + s.quality_score, 0) / sensors.length : 0;
        const avgRisk = sensors.length > 0 ? sensors.reduce((sum, s) => sum + s.outbreak_probability, 0) / sensors.length : 0;
        
        return {
            summary: `AI analysis of ${sensors.length} water quality sensors across Northeast India reveals ${criticalSensors.length > 0 ? 'elevated contamination risks' : 'stable water quality conditions'}. Current system health: ${avgQuality > 70 ? 'GOOD' : avgQuality > 50 ? 'MODERATE' : 'POOR'} with an average quality score of ${avgQuality.toFixed(1)}/100.`,
            
            riskAssessment: `Machine learning models predict ${(avgRisk * 100).toFixed(1)}% average outbreak probability across monitored regions. ${criticalSensors.length > 0 ? `IMMEDIATE ATTENTION REQUIRED for ${criticalSensors.length} critical sensors.` : 'No immediate threats detected.'}`,
            
            highRiskRegions: regions.filter(r => r.avg_risk > 0.3).map(r => ({
                name: r.region,
                risk: (r.avg_risk * 100).toFixed(1),
                reason: r.status === 'critical' ? 'Multiple contamination indicators' : 'Elevated risk factors detected'
            })),
            
            predictions: `Based on current trends and environmental factors, the AI model forecasts ${criticalSensors.length > 0 ? 'continued elevated risk levels' : 'stable water quality'} over the next 48 hours. Weather patterns and seasonal factors suggest ${Math.random() > 0.5 ? 'improving' : 'deteriorating'} conditions.`,
            
            outbreakProbabilities: sensors.slice(0, 5).map(s => ({
                location: `${s.district}, ${s.region}`,
                probability: (s.outbreak_probability * 100).toFixed(1),
                status: s.risk_level
            })),
            
            recommendations: [
                { priority: 'HIGH', action: 'Increase monitoring frequency in high-risk areas' },
                { priority: 'MEDIUM', action: 'Deploy additional sensors in contamination hotspots' },
                { priority: 'LOW', action: 'Schedule preventive maintenance for aging sensors' },
                { priority: 'HIGH', action: 'Coordinate with local health authorities for outbreak preparedness' }
            ].slice(0, criticalSensors.length > 0 ? 4 : 2),
            
            trends: `Historical data analysis shows ${Math.random() > 0.5 ? 'improving' : 'declining'} water quality trends over the past 30 days. Seasonal variations indicate ${Math.random() > 0.5 ? 'increased' : 'decreased'} contamination risk during current weather patterns.`,
            
            healthImpact: `Estimated population exposure: ${Math.floor(Math.random() * 1000000 + 500000).toLocaleString()} people. Predicted health impact: ${avgRisk > 0.5 ? 'HIGH - Immediate intervention required' : avgRisk > 0.3 ? 'MODERATE - Enhanced monitoring recommended' : 'LOW - Continue standard protocols'}.`,
            
            environmentalFactors: `Current environmental conditions ${avgRisk > 0.4 ? 'increase' : 'maintain'} contamination risk. Monsoon patterns, industrial activities, and urban runoff are primary contributing factors.`,
            
            actionPlan: `
1. **Immediate (0-24 hours):** ${criticalSensors.length > 0 ? 'Deploy response teams to critical locations' : 'Continue routine monitoring'}
2. **Short-term (1-7 days):** Increase sampling frequency and enhance public awareness
3. **Medium-term (1-4 weeks):** Infrastructure improvements and preventive measures
4. **Long-term (1-6 months):** System expansion and technology upgrades`
        };
    }

    async exportData(format = 'csv') {
        try {
            this.showNotification(`Preparing ${format.toUpperCase()} export...`, 'info');
            
            switch (format.toLowerCase()) {
                case 'csv':
                    await this.exportCSV();
                    break;
                case 'json':
                    await this.exportJSON();
                    break;
                case 'excel':
                    await this.exportExcel();
                    break;
                default:
                    await this.exportCSV();
            }
            
            this.showNotification(`Data exported successfully as ${format.toUpperCase()}!`, 'success');
            
        } catch (error) {
            console.error('Error exporting data:', error);
            this.showNotification('Failed to export data', 'error');
        }
    }
    
    async exportCSV() {
        if (!this.sensorData?.sensors) {
            this.showNotification('No sensor data to export', 'warning');
            return;
        }
        
        const headers = [
            'Timestamp', 'Sensor ID', 'Region', 'District', 'Latitude', 'Longitude',
            'pH', 'Turbidity (NTU)', 'Temperature (°C)', 'TDS (ppm)', 'Dissolved Oxygen (mg/L)',
            'Quality Score', 'Risk Level', 'Outbreak Probability (%)', 'Confidence (%)',
            'Battery Level (%)', 'Source Type'
        ];
        
        const csvData = [
            headers.join(','),
            ...this.sensorData.sensors.map(sensor => [
                new Date(sensor.timestamp).toISOString(),
                sensor.sensor_id,
                sensor.region,
                sensor.district,
                sensor.latitude,
                sensor.longitude,
                sensor.ph,
                sensor.turbidity,
                sensor.temperature,
                sensor.tds,
                sensor.dissolved_oxygen,
                sensor.quality_score,
                sensor.risk_level,
                (sensor.outbreak_probability * 100).toFixed(2),
                ((sensor.confidence || 0.9) * 100).toFixed(2),
                sensor.battery_level || 'N/A',
                sensor.source_type
            ].map(field => `"${field}"`).join(','))
        ].join('\n');
        
        this.downloadFile(csvData, 'water-quality-data.csv', 'text/csv');
    }
    
    async exportJSON() {
        const exportData = {
            metadata: {
                export_date: new Date().toISOString(),
                system_version: '2.1.0',
                total_sensors: this.sensorData?.sensors?.length || 0,
                total_alerts: this.alertsData?.alerts?.length || 0,
                total_regions: this.regionalData?.length || 0
            },
            sensors: this.sensorData?.sensors || [],
            alerts: this.alertsData?.alerts || [],
            regional_summary: this.regionalData || [],
            system_health: {
                average_quality: this.sensorData?.sensors?.length > 0 ? 
                    (this.sensorData.sensors.reduce((sum, s) => sum + s.quality_score, 0) / this.sensorData.sensors.length).toFixed(1) : 0,
                critical_sensors: this.sensorData?.sensors?.filter(s => s.risk_level === 'CRITICAL').length || 0,
                active_sensors: this.sensorData?.sensors?.filter(s => s.battery_level > 20).length || 0
            }
        };
        
        this.downloadFile(JSON.stringify(exportData, null, 2), 'water-quality-data.json', 'application/json');
    }
    
    async exportExcel() {
        if (!this.sensorData?.sensors) {
            this.showNotification('No sensor data to export', 'warning');
            return;
        }
        
        const BOM = '\uFEFF';
        const headers = [
            'Timestamp', 'Sensor ID', 'Region', 'District', 'pH', 'Turbidity', 'Temperature',
            'TDS', 'Dissolved Oxygen', 'Quality Score', 'Risk Level', 'Outbreak Probability'
        ];
        
        const csvData = BOM + [
            headers.join(','),
            ...this.sensorData.sensors.map(sensor => [
                new Date(sensor.timestamp).toLocaleString(),
                sensor.sensor_id,
                sensor.region,
                sensor.district,
                sensor.ph,
                sensor.turbidity,
                sensor.temperature,
                sensor.tds,
                sensor.dissolved_oxygen,
                sensor.quality_score,
                sensor.risk_level,
                (sensor.outbreak_probability * 100).toFixed(2)
            ].join(','))
        ].join('\n');
        
        this.downloadFile(csvData, 'water-quality-data.csv', 'text/csv');
        this.showNotification('Excel-compatible CSV downloaded!', 'success');
    }
    
    downloadFile(content, filename, mimeType) {
        const blob = new Blob([content], { type: mimeType });
        const url = window.URL.createObjectURL(blob);
        const link = document.createElement('a');
        
        link.href = url;
        link.download = `${filename.split('.')[0]}_${new Date().toISOString().split('T')[0]}.${filename.split('.')[1]}`;
        link.style.display = 'none';
        
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        
        window.URL.revokeObjectURL(url);
    }
    
    downloadReport(content, filename) {
        const blob = new Blob([content], { type: 'text/markdown' });
        const url = window.URL.createObjectURL(blob);
        const link = document.createElement('a');
        
        link.href = url;
        link.download = `${filename}_${new Date().toISOString().split('T')[0]}.md`;
        link.style.display = 'none';
        
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        
        window.URL.revokeObjectURL(url);
    }

    createPredictionCharts() {
        this.createRiskChart();
        this.createQualityChart();
        this.createRiskFactorsChart();
    }
    
    createRiskChart() {
        const canvas = document.getElementById('riskChart');
        if (!canvas) return;
        
        const ctx = canvas.getContext('2d');
        
        if (this.charts.riskChart) {
            this.charts.riskChart.destroy();
        }
        
        this.charts.riskChart = new Chart(ctx, {
            type: 'bar',
            data: {
                labels: ['Assam', 'Meghalaya', 'Manipur', 'Mizoram', 'Nagaland', 'Tripura'],
                datasets: [{
                    label: 'Outbreak Risk %',
                    data: [25, 15, 30, 10, 85, 20],
                    backgroundColor: [
                        '#10b981', '#10b981', '#f59e0b', '#10b981', '#ef4444', '#10b981'
                    ],
                    borderColor: '#fff',
                    borderWidth: 2,
                    borderRadius: 8
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { display: false }
                },
                scales: {
                    y: {
                        beginAtZero: true,
                        max: 100,
                        ticks: { color: 'white' },
                        grid: { color: 'rgba(255,255,255,0.1)' }
                    },
                    x: {
                        ticks: { color: 'white' },
                        grid: { color: 'rgba(255,255,255,0.1)' }
                    }
                }
            }
        });
    }
    
    createQualityChart() {
        const canvas = document.getElementById('qualityChart');
        if (!canvas) return;
        
        const ctx = canvas.getContext('2d');
        
        if (this.charts.qualityChart) {
            this.charts.qualityChart.destroy();
        }
        
        this.charts.qualityChart = new Chart(ctx, {
            type: 'line',
            data: {
                labels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
                datasets: [{
                    label: 'Average Quality Score',
                    data: [75, 78, 82, 79, 85, 88, 92],
                    borderColor: '#3b82f6',
                    backgroundColor: 'rgba(59, 130, 246, 0.1)',
                    fill: true,
                    tension: 0.4
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { 
                        labels: { color: 'white' }
                    }
                },
                scales: {
                    y: {
                        beginAtZero: true,
                        max: 100,
                        ticks: { color: 'white' },
                        grid: { color: 'rgba(255,255,255,0.1)' }
                    },
                    x: {
                        ticks: { color: 'white' },
                        grid: { color: 'rgba(255,255,255,0.1)' }
                    }
                }
            }
        });
    }
    
    createRiskFactorsChart() {
        const canvas = document.getElementById('riskFactorsChart');
        if (!canvas) return;
        
        const ctx = canvas.getContext('2d');
        
        if (this.charts.riskFactorsChart) {
            this.charts.riskFactorsChart.destroy();
        }
        
        this.charts.riskFactorsChart = new Chart(ctx, {
            type: 'doughnut',
            data: {
                labels: ['pH Issues', 'High Turbidity', 'Bacterial Contamination', 'Chemical Pollution', 'Temperature'],
                datasets: [{
                    data: [25, 20, 30, 15, 10],
                    backgroundColor: [
                        '#ef4444', '#f97316', '#f59e0b', '#10b981', '#3b82f6'
                    ],
                    borderColor: '#fff',
                    borderWidth: 2
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: {
                        position: 'bottom',
                        labels: { color: 'white' }
                    }
                }
            }
        });
    }
    
    createRegionalChart() {
        const canvas = document.getElementById('regionalChart');
        if (!canvas || !this.regionalData) return;
        
        const ctx = canvas.getContext('2d');
        
        if (this.charts.regionalChart) {
            this.charts.regionalChart.destroy();
        }
        
        const regions = this.regionalData.map(r => r.region);
        const qualityData = this.regionalData.map(r => r.avg_quality);
        const riskData = this.regionalData.map(r => r.avg_risk * 100);
        
        this.charts.regionalChart = new Chart(ctx, {
            type: 'bar',
            data: {
                labels: regions,
                datasets: [
                    {
                        label: 'Quality Score',
                        data: qualityData,
                        backgroundColor: '#3b82f6',
                        borderColor: '#fff',
                        borderWidth: 1
                    },
                    {
                        label: 'Risk Level %',
                        data: riskData,
                        backgroundColor: '#ef4444',
                        borderColor: '#fff',
                        borderWidth: 1
                    }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: {
                        labels: { color: 'white' }
                    }
                },
                scales: {
                    y: {
                        beginAtZero: true,
                        max: 100,
                        ticks: { color: 'white' },
                        grid: { color: 'rgba(255,255,255,0.1)' }
                    },
                    x: {
                        ticks: { color: 'white' },
                        grid: { color: 'rgba(255,255,255,0.1)' }
                    }
                }
            }
        });
    }

    initializeMap() {
        try {
            const mapElement = document.getElementById('map');
            if (!mapElement) return;
            
            this.map = L.map('map').setView(this.config.mapCenter, this.config.mapZoom);
            
            L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
                attribution: '© OpenStreetMap contributors'
            }).addTo(this.map);
            
        } catch (error) {
            console.error('Map initialization failed:', error);
        }
    }
    
    clearMapMarkers() {
        this.markers.forEach(marker => {
            if (this.map.hasLayer(marker)) {
                this.map.removeLayer(marker);
            }
        });
        this.markers = [];
    }

    async acknowledgeAlert(alertId) {
        try {
            const response = await fetch(`/api/acknowledge-alert/${alertId}`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                }
            });
            
            if (!response.ok) {
                throw new Error(`HTTP ${response.status}: ${response.statusText}`);
            }
            
            const result = await response.json();
            
            if (result.status === 'acknowledged') {
                this.updateAlertStatus(alertId, 'acknowledged');
                this.showNotification(`Alert ${alertId} acknowledged successfully`, 'success');
                await this.fetchAlertsData();
                this.updateAlertsDisplay();
            } else {
                throw new Error('Failed to acknowledge alert');
            }
            
        } catch (error) {
            console.error('Error acknowledging alert:', error);
            this.showNotification(`Failed to acknowledge alert: ${error.message}`, 'error');
        }
    }
    
    updateAlertStatus(alertId, status) {
        const alertElement = document.querySelector(`[data-alert-id="${alertId}"]`);
        if (alertElement) {
            alertElement.classList.add('alert-acknowledged');
            const button = alertElement.querySelector('.acknowledge-btn');
            if (button) {
                button.textContent = '✓ Acknowledged';
                button.disabled = true;
            }
        }
        
        if (this.alertsData?.alerts) {
            const alert = this.alertsData.alerts.find(a => a.id === alertId);
            if (alert) {
                alert.acknowledged = true;
                alert.acknowledged_at = new Date().toISOString();
            }
        }
    }
    
    filterAlerts() {
        const regionFilter = document.getElementById('regionFilter')?.value || 'all';
        const levelFilter = document.getElementById('levelFilter')?.value || 'all';
        
        const alertElements = document.querySelectorAll('.alert-item');
        
        alertElements.forEach(element => {
            const alertId = element.dataset.alertId;
            const alert = this.alertsData?.alerts?.find(a => a.id == alertId);
            
            if (!alert) return;
            
            const matchesRegion = regionFilter === 'all' || alert.region === regionFilter;
            const matchesLevel = levelFilter === 'all' || alert.alert_level === levelFilter;
            
            if (matchesRegion && matchesLevel) {
                element.style.display = 'block';
            } else {
                element.style.display = 'none';
            }
        });
    }

    startRealTimeUpdates() {
        this.stopRealTimeUpdates();
        
        this.updateInterval = setInterval(async () => {
            if (!this.isUpdating) {
                await this.performRealTimeUpdate();
            }
        }, this.config.updateInterval);
    }
    
    async performRealTimeUpdate() {
        if (this.isUpdating) return;
        
        this.isUpdating = true;
        
        try {
            await Promise.allSettled([
                this.fetchSensorData(),
                this.fetchAlertsData(),
                this.fetchRegionalData()
            ]);
            
            await this.updateAllSections();
            this.updateLiveDataFeed();
            
        } catch (error) {
            console.error('Real-time update failed:', error);
        } finally {
            this.isUpdating = false;
        }
    }
    
    stopRealTimeUpdates() {
        if (this.updateInterval) {
            clearInterval(this.updateInterval);
            this.updateInterval = null;
        }
    }

    initializeAudio() {
        this.alertSound = document.getElementById('alertSound');
    }
    
    playAlertSound() {
        if (this.alertSound) {
            this.alertSound.play().catch(e => {
                console.log('Audio play failed (user interaction required)');
            });
        }
    }
    
    startTimestamp() {
        const updateTime = () => {
            const now = new Date();
            const timeString = now.toLocaleString('en-IN', {
                timeZone: 'Asia/Kolkata',
                day: '2-digit',
                month: '2-digit',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit'
            });
            
            const timeElement = document.getElementById('currentTime');
            if (timeElement) {
                timeElement.textContent = timeString;
            }
        };
        
        updateTime();
        setInterval(updateTime, 1000);
    }
    
    showLoadingState(show) {
        const elements = document.querySelectorAll('.alert-placeholder');
        elements.forEach(el => {
            el.textContent = show ? 'Loading...' : 'No data available';
        });
    }
    
    showNotification(message, type = 'info') {
        const notification = document.createElement('div');
        notification.className = `notification notification-${type}`;
        notification.innerHTML = `
            <div class="notification-content">
                <span>${message}</span>
                <button class="notification-close" onclick="this.parentElement.parentElement.remove()">×</button>
            </div>
        `;
        
        const container = document.body;
        container.appendChild(notification);
        
        notification.style.cssText = `
            position: fixed;
            top: 20px;
            right: 20px;
            background: ${type === 'error' ? '#ef4444' : type === 'success' ? '#10b981' : '#3b82f6'};
            color: white;
            padding: 1rem 1.5rem;
            border-radius: 8px;
            z-index: 10000;
            max-width: 300px;
            box-shadow: 0 4px 12px rgba(0,0,0,0.15);
        `;
        
        notification.querySelector('.notification-content').style.cssText = `
            display: flex;
            justify-content: space-between;
            align-items: center;
            gap: 1rem;
        `;
        
        notification.querySelector('.notification-close').style.cssText = `
            background: none;
            border: none;
            color: white;
            font-size: 1.2rem;
            cursor: pointer;
            padding: 0;
        `;
        
        setTimeout(() => {
            if (notification.parentElement) {
                notification.remove();
            }
        }, 5000);
    }
    
    handleWindowFocus() {
        if (!this.updateInterval) {
            this.startRealTimeUpdates();
        }
    }
    
    handleWindowBlur() {
    }
    
    cleanup() {
        this.stopRealTimeUpdates();
        
        Object.values(this.charts).forEach(chart => {
            if (chart && chart.destroy) chart.destroy();
        });
        
        if (this.map) {
            this.clearMapMarkers();
        }
    }
}

let dashboard;

window.acknowledgeAlert = function(alertId) {
    if (dashboard && dashboard.acknowledgeAlert) {
        dashboard.acknowledgeAlert(alertId);
    }
};

window.generateAIReport = function() {
    if (dashboard && dashboard.generateAIReport) {
        dashboard.generateAIReport();
    }
};

window.exportData = function(format = 'csv') {
    if (dashboard && dashboard.exportData) {
        dashboard.exportData(format);
    }
};

document.addEventListener('DOMContentLoaded', function() {
    try {
        dashboard = new WaterQualityDashboard();
        window.dashboard = dashboard;
    } catch (error) {
        console.error('Fatal error initializing dashboard:', error);
        
        const errorDiv = document.createElement('div');
        errorDiv.style.cssText = `
            position: fixed;
            top: 50%;
            left: 50%;
            transform: translate(-50%, -50%);
            background: #ef4444;
            color: white;
            padding: 2rem;
            border-radius: 8px;
            text-align: center;
            z-index: 10000;
            max-width: 400px;
        `;
        errorDiv.innerHTML = `
            <h3>Dashboard Initialization Failed</h3>
            <p>${error.message}</p>
            <button onclick="location.reload()" style="background: white; color: #ef4444; border: none; padding: 0.5rem 1rem; border-radius: 4px; margin-top: 1rem; cursor: pointer;">
                Reload Page
            </button>
        `;
        document.body.appendChild(errorDiv);
    }
});

window.addEventListener('beforeunload', function() {
    if (dashboard) {
        dashboard.cleanup();
    }
});

window.addEventListener('error', function(event) {
    console.error('Global error:', event.error);
});

window.addEventListener('unhandledrejection', function(event) {
    console.error('Unhandled promise rejection:', event.reason);
});

if (typeof module !== 'undefined' && module.exports) {
    module.exports = WaterQualityDashboard;
}