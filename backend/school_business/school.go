package school

import (
	"database/sql"
	"time"
)

// Student represents an admitted student in the school business module
type Student struct {
	ID             string    `json:"id"`
	RollNo         string    `json:"rollNo"`
	FullName       string    `json:"fullName"`
	Grade          string    `json:"grade"`
	Section        string    `json:"section"`
	GuardianName   string    `json:"guardianName"`
	Phone          string    `json:"phone"`
	FeeStatus      string    `json:"feeStatus"`
	AdmissionDate  string    `json:"admissionDate"`
	Status         string    `json:"status"`
	IsSynced       bool      `json:"isSynced"`
	CreatedAt      time.Time `json:"createdAt"`
}

// FeeChallan represents a generated fee invoice
type FeeChallan struct {
	ID          string  `json:"id"`
	ChallanNo   string  `json:"challanNo"`
	StudentName string  `json:"studentName"`
	RollNo      string  `json:"rollNo"`
	Grade       string  `json:"grade"`
	Month       string  `json:"month"`
	Tuition     float64 `json:"tuition"`
	LabFee      float64 `json:"labFee"`
	Discount    float64 `json:"discount"`
	Total       float64 `json:"total"`
	Status      string  `json:"status"`
	DueDate     string  `json:"dueDate"`
	PaidDate    string  `json:"paidDate,omitempty"`
}

// ExamResult represents student academic scorecard
type ExamResult struct {
	ID            string  `json:"id"`
	ExamID        string  `json:"examId"`
	StudentID     string  `json:"studentId"`
	RollNo        string  `json:"rollNo"`
	StudentName   string  `json:"studentName"`
	Grade         string  `json:"grade"`
	Subject       string  `json:"subject"`
	MarksObtained float64 `json:"marksObtained"`
	TotalMarks    float64 `json:"totalMarks"`
	Percentage    float64 `json:"percentage"`
	GradeLetter   string  `json:"gradeLetter"`
	Remarks       string  `json:"remarks"`
}

// LiveRoom represents a scheduled classroom, extra class, PTM, or executive meeting
type LiveRoom struct {
	ID                    string `json:"id"`
	TenantID              string `json:"tenantId"`
	BranchID              string `json:"branchId"`
	WingID                string `json:"wingId"`
	RoomCode              string `json:"roomCode"`
	Title                 string `json:"title"`
	RoomType              string `json:"roomType"`
	HostUserID            string `json:"hostUserId"`
	HostName              string `json:"hostName"`
	HostRole              string `json:"hostRole"`
	SubstituteTeacherID   string `json:"substituteTeacherId,omitempty"`
	SubstituteTeacherName string `json:"substituteTeacherName,omitempty"`
	TargetRole            string `json:"targetRole"`
	TargetGrade           string `json:"targetGrade,omitempty"`
	TargetSection         string `json:"targetSection,omitempty"`
	Subject               string `json:"subject,omitempty"`
	TimetableID           string `json:"timetableId,omitempty"`
	ScheduledDate         string `json:"scheduledDate"`
	StartTime             string `json:"startTime"`
	EndTime               string `json:"endTime"`
	Status                string `json:"status"`
	IsLocked              bool   `json:"isLocked"`
	AllowStudentMic       bool   `json:"allowStudentMic"`
	AllowStudentCam       bool   `json:"allowStudentCam"`
	AllowChat             bool   `json:"allowChat"`
	RecordEnabled         bool   `json:"recordEnabled"`
	StartedAt               string `json:"startedAt,omitempty"`
	EndedAt                 string `json:"endedAt,omitempty"`
	CreatedAt               string `json:"createdAt"`
	ActiveParticipantsCount int    `json:"activeParticipantsCount"`
}

// LiveParticipant tracks live session presence, stealth audit joins, and online attendance
type LiveParticipant struct {
	ID                string `json:"id"`
	RoomID            string `json:"roomId"`
	TenantID          string `json:"tenantId"`
	UserID            string `json:"userId"`
	UserName          string `json:"userName"`
	Role              string `json:"role"`
	Grade             string `json:"grade,omitempty"`
	IsStealthObserver bool   `json:"isStealthObserver"`
	JoinedAt          string `json:"joinedAt"`
	LeftAt            string `json:"leftAt,omitempty"`
	DurationSeconds   int    `json:"durationSeconds"`
	HandRaised        bool   `json:"handRaised"`
	IsMutedByHost     bool   `json:"isMutedByHost"`
	AttendanceMarked  bool   `json:"attendanceMarked"`
}

// LiveRecording represents a lecture recording entry pending/approved for students
type LiveRecording struct {
	ID              string `json:"id"`
	RoomID          string `json:"roomId"`
	TenantID        string `json:"tenantId"`
	BranchID        string `json:"branchId"`
	WingID          string `json:"wingId"`
	Title           string `json:"title"`
	Grade           string `json:"grade,omitempty"`
	Subject         string `json:"subject,omitempty"`
	TeacherName     string `json:"teacherName"`
	DurationSeconds int    `json:"durationSeconds"`
	FileURL         string `json:"fileUrl"`
	StorageProvider string `json:"storageProvider"`
	ApprovalStatus  string `json:"approvalStatus"`
	ApprovedBy      string `json:"approvedBy,omitempty"`
	CreatedAt       string `json:"createdAt"`
}

// LiveAccessGrant represents an Owner-issued dynamic/temporary ("Filhal Access") override
type LiveAccessGrant struct {
	UserID      string          `json:"userId"`
	UserName    string          `json:"userName"`
	Role        string          `json:"role"`
	Enabled     bool            `json:"enabled"`
	Preset      string          `json:"preset"`
	Permissions map[string]bool `json:"permissions"`
	ExpiresAt   string          `json:"expiresAt,omitempty"`
	GrantedBy   string          `json:"grantedBy"`
	GrantedAt   string          `json:"grantedAt"`
}

// LivePolicy governs Remote School mode and dynamic role/user live-class permissions
type LivePolicy struct {
	TenantID                    string                     `json:"tenantId"`
	CampusOperatingMode         string                     `json:"campusOperatingMode"`
	AutoMarkAttendanceMinPct    int                        `json:"autoMarkAttendanceMinPct"`
	RequireFaceCheckOnJoin      bool                       `json:"requireFaceCheckOnJoin"`
	AllowOwnerStealthObserve    bool                       `json:"allowOwnerStealthObserve"`
	AllowPrincipalStealthObserve bool                      `json:"allowPrincipalStealthObserve"`
	DefaultAllowStudentCam      bool                       `json:"defaultAllowStudentCam"`
	DefaultAllowStudentChat     bool                       `json:"defaultAllowStudentChat"`
	FeeDefaulterLivePolicy      string                     `json:"feeDefaulterLivePolicy"`
	TeacherLateAlertMinutes     int                        `json:"teacherLateAlertMinutes"`
	RoleAccess                  map[string]map[string]bool `json:"roleAccess"`
	OperatorOverrides           map[string]LiveAccessGrant `json:"operatorOverrides"`
	UpdatedBy                   string                     `json:"updatedBy"`
	UpdatedAt                   string                     `json:"updatedAt"`
}

// HardwareDeviceRecord represents a registered external biometric or gate scanner terminal
type HardwareDeviceRecord struct {
	ID              string `json:"id"`
	TenantID        string `json:"tenantId"`
	BranchID        string `json:"branchId"`
	WingID          string `json:"wingId"`
	DeviceName      string `json:"deviceName"`
	DeviceType      string `json:"deviceType"`
	ConnectionMode  string `json:"connectionMode"`
	HostOrEndpoint  string `json:"hostOrEndpoint"`
	GateName        string `json:"gateName"`
	HasDeviceSecret bool   `json:"hasDeviceSecret"`
	Status          string `json:"status"`
	LastHeartbeatAt string `json:"lastHeartbeatAt,omitempty"`
	LastPunchAt     string `json:"lastPunchAt,omitempty"`
	PunchCount      int    `json:"punchCount"`
}

// HardwarePunchPayload represents a push punch event from ZKTeco, Hikvision, eSSL, USB Optical, or RFID gate reader
type HardwarePunchPayload struct {
	DeviceID              string    `json:"deviceId"`
	MachineType           string    `json:"machineType"`
	DeviceUserPIN         string    `json:"deviceUserPin,omitempty"`
	RFIDUid               string    `json:"rfidUid,omitempty"`
	MemberCode            string    `json:"memberCode,omitempty"`
	PunchType             string    `json:"punchType,omitempty"`
	PunchTime             string    `json:"punchTime,omitempty"`
	FingerprintDescriptor []float64 `json:"fingerprintDescriptor,omitempty"`
}

// SchoolService provides offline-first database access for schools
type SchoolService struct {
	db *sql.DB
}

func NewSchoolService(db *sql.DB) *SchoolService {
	return &SchoolService{db: db}
}
