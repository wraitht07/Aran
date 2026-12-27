/* ARAN — clearly separated synthetic mock data for the offline prototype.
 * Sample records mirror the fictional CSV fixtures under data/samples/.
 * Nothing here is real police data; no credentials or secrets are stored.
 */
(function () {
  "use strict";

  const USERS = {
    io: { id: "IO-01", name: "R. Anitha", initials: "RA", role: "IO", title: "Investigating Officer" },
    io2: { id: "IO-02", name: "K. Selvam", initials: "KS", role: "IO", title: "Investigating Officer" },
    admin: { id: "ADMIN-01", name: "S. Meera", initials: "SM", role: "Admin", title: "Administrator" }
  };

  const CASES = [
    {
      case_id: "CASE-FIR-104-2026", title: "Online fraud — UPI mule ring", status: "ongoing",
      assigned_io: "IO-01", fir_number: "FIR_104_2026", folder_ref: "CASE_FOLDER_FIR_104_2026",
      focus_phone: "9444012345", case_tags: ["FIR_104_2026"],
      created_at: "2026-12-26T09:15:00+05:30", updated_at: "2026-12-27T10:42:00+05:30",
      description: "Fictional UPI fraud demonstration bound to the supplied sample CDR, IPDR, CAF and bank statement extracts.",
      last_activity: "2026-12-27T10:42:00+05:30", pending_actions: 2,
      related_cases: ["CASE-FIR-089-2026", "CASE-FIR-062-2026"],
      folder_assigned: true, parsed_confirmed: true,
      intake_note: "IO confirmed simulated parse of 4 sample CSV files during demo setup (see Activity)."
    },
    {
      case_id: "CASE-FIR-089-2026", title: "SIM-swap & KYC mismatch", status: "pending",
      assigned_io: "IO-02", fir_number: "FIR_089_2026", folder_ref: "CASE_FOLDER_FIR_089_2026",
      focus_phone: "9003099887", case_tags: ["FIR_089_2026"],
      created_at: "2026-12-24T14:05:00+05:30", updated_at: "2026-12-26T17:20:00+05:30",
      description: "Fictional case examining conflicting subscriber records and an out-of-circle call cluster.",
      last_activity: "2026-12-26T17:20:00+05:30", pending_actions: 1,
      related_cases: ["CASE-FIR-104-2026"],
      folder_assigned: true, parsed_confirmed: true,
      intake_note: "IO confirmed simulated parse of sample extracts; 1 conflicted record awaits review."
    },
    {
      case_id: "CASE-FIR-062-2026", title: "Phishing portal — mule account trail", status: "ongoing",
      assigned_io: "IO-01", fir_number: "FIR_062_2026", folder_ref: "CASE_FOLDER_FIR_062_2026",
      focus_phone: "9840911223", case_tags: ["FIR_062_2026"],
      created_at: "2026-12-18T11:30:00+05:30", updated_at: "2026-12-25T16:08:00+05:30",
      description: "Fictional phishing case with shared IMEI and session window overlap between sample CDR and IPDR rows.",
      last_activity: "2026-12-25T16:08:00+05:30", pending_actions: 3,
      related_cases: ["CASE-FIR-104-2026", "CASE-FIR-041-2026"],
      folder_assigned: true, parsed_confirmed: true,
      intake_note: "IO confirmed simulated parse of sample extracts."
    },
    {
      case_id: "CASE-FIR-041-2026", title: "Harassment call cluster", status: "completed",
      assigned_io: "IO-02", fir_number: "FIR_041_2026", folder_ref: "CASE_FOLDER_FIR_041_2026",
      focus_phone: "9176544321", case_tags: ["FIR_041_2026"],
      created_at: "2026-11-02T10:00:00+05:30", updated_at: "2026-12-10T18:45:00+05:30",
      description: "Fictional completed demonstration case retained for audit and related-case comparison.",
      last_activity: "2026-12-10T18:45:00+05:30", pending_actions: 0,
      related_cases: ["CASE-FIR-062-2026"],
      folder_assigned: true, parsed_confirmed: true,
      intake_note: "IO confirmed simulated parse during demo setup; case closed in sample audit trail."
    }
  ];

  const FILE_PREVIEWS = {
    "CDR.csv": [
      "# BHARTI AIRTEL LIMITED - TAMIL NADU CIRCLE - LAW ENFORCEMENT CDR EXTRACT (FICTIONAL SAMPLE)",
      "# Case Ref: FIR_104_2026 | Generated: 2026-12-26 18:30:00 IST",
      "L3: Caller_Number,Called_Number,Call_Date,Call_Time,Duration_Sec,Call_Type,IMEI,IMSI,Cell_ID,Operator,Case_Tag",
      "L4: 9840911223,9444012345,2026-12-20,23:14:10,312,OUTGOING,356938035643809,404451234567890,404-45-1021-881,Airtel TN,FIR_104_2026",
      "L5: 9840911223,9444012345,2026-12-20,23:28:45,485,OUTGOING,356938035643809,404451234567890,404-45-1021-881,Airtel TN,FIR_104_2026",
      "L6: 9840911223,9444012345,2026-12-20,23:46:02,190,OUTGOING,356938035643809,404451234567890,404-45-1021-882,Airtel TN,FIR_104_2026",
      "L7: 9176544321,9444012345,2026-12-21,09:15:00,64,INCOMING,864219044112233,405869876543210,405-86-2044-112,Jio TN,FIR_104_2026",
      "L8: 98409XXXXX,9444012345,2026-12-20,,120,OUTGOING,356938035643809,404451234567890,404-45-1021-881,Airtel TN,FIR_104_2026",
      "L9: 9840911223,9003099887,2026-12-18,14:12:33,210,OUTGOING,356938035643809,404451234567890,404-45-3011-409,Airtel TN,FIR_089_2026_CONFLICT",
      "L10: CORRUPT_ROW_MISSING_COLUMNS,9444012345"
    ],
    "IPDR.csv": [
      "L1: MSISDN,IMEI,Source_IP,Source_Port,Destination_IP,Destination_Port,Session_Start_IST,Session_End_IST,Bytes_Up,Bytes_Down,ISP_Name",
      "L2: 9840911223,356938035643809,49.37.214.88,51422,142.250.195.46,443,2026-12-20 23:10:00,2026-12-20 23:55:12,184200,942100,Bharti Airtel Ltd",
      "L3: 9840911223,356938035643809,49.37.214.88,51488,157.240.22.35,443,2026-12-20 23:47:10,2026-12-20 23:51:40,64100,218900,Bharti Airtel Ltd",
      "L4: 9840911223,356938035643809,103.118.44.19,60112,172.67.188.24,443,2026-12-20 23:12:05,2026-12-20 23:40:00,92100,410200,ACT Fibernet (CONFLICTING_ISP)",
      "L5: 9176544321,864219044112233,157.49.112.90,44120,104.21.44.12,443,2026-12-21 09:10:00,2026-12-21 09:20:00,45000,120000,Reliance Jio Infocomm Ltd",
      "L6: 9840911223,356938035643809,49.37.214.88,51429,142.250.195.46,443,2026-12-20 23:59:00,2026-12-20 23:30:00,1200,3400,Bharti Airtel Ltd",
      "L7: 98409XXXXX,356938035643809,49.37.214.88,51500,MISSING_DEST_IP"
    ],
    "CAF.csv": [
      "L1: Mobile_Number,Subscriber_Name,Father_Name,Address,ID_Proof_Type,ID_Last4,Activation_Date,Operator,Circle,Status",
      "L2: 9840911223,Karthikeyan S,Subramanian R,\"No 14, Anna Nagar 3rd Street, Chennai 600040\",Aadhaar,8821,2026-11-02,Bharti Airtel Ltd,Tamil Nadu,ACTIVE",
      "L3: 9176544321,Meenakshi Sundaram,Sundaram P,\"Plot 8, KK Nagar, Madurai 625020\",Voter_ID,4410,2025-06-19,Reliance Jio Infocomm Ltd,Tamil Nadu,ACTIVE",
      "L4: 9444012345,Ramesh Kumar,Venkatesh K,\"22 Gandhi Road, Tambaram, Chennai 600045\",Aadhaar,1109,2021-03-14,BSNL Mobile,Tamil Nadu,ACTIVE",
      "L5: 98409XXXXX,UNREADABLE_SMUDGE,UNKNOWN,\"Smudged scan - partially illegible\",Aadhaar,XXXX,2026-10-11,Bharti Airtel Ltd,Tamil Nadu,SUSPENDED",
      "L6: 9003099887,Prakash Raj,Natarajan M,\"19 Cross Cut Road, Coimbatore 641012\",PAN,992A,2024-08-22,Vodafone Idea Ltd,Tamil Nadu,ACTIVE",
      "L7: 9840911223,Karthikeyan S (DUPLICATE_CONFLICT),Subramanian R,\"Old Address - Salem 636001\",Aadhaar,8821,2026-11-02,Reliance Jio Infocomm Ltd,Tamil Nadu,CONFLICT_ISP"
    ],
    "bank_sample.csv": [
      "L1: Txn_Date,Txn_Time_IST,Account_No,Account_Holder,Linked_Mobile,UPI_ID,Counterparty_Account,UTR_Number,Txn_Type,Amount_INR,Bank_Name",
      "L2: 2026-12-20,23:49:18,30918273645,Ramesh Kumar (Victim),9444012345,ramesh.k@oksbi,501004829104,HDFC0004928173,DEBIT,185000.00,State Bank of India",
      "L3: 2026-12-20,23:49:19,501004829104,Karthikeyan S,9840911223,karthik.mule@okhdfcbank,30918273645,HDFC0004928173,CREDIT,185000.00,HDFC Bank",
      "L4: 2026-12-20,23:54:02,501004829104,Karthikeyan S,9840911223,karthik.mule@okhdfcbank,918273645501,HDFC0004928991,DEBIT,180000.00,HDFC Bank",
      "L5: 2026-12-21,10:05:00,501004829104,Karthikeyan S,9840911223,karthik.mule@okhdfcbank,UNKNOWN_ACC,,CREDIT,45000.00,HDFC Bank",
      "L6: 2026-12-19,11:20:00,778899001122,Unrelated Trader,9940011122,trader@okicici,665544332211,ICIC0009911223,CREDIT,12500.00,ICICI Bank",
      "L7: 2026-12-21,14:15:10,501004829104,Karthikeyan S,98409XXXXX,karthik.mule@okhdfcbank,918273645501,MISSING_AMT_ROW,DEBIT,,HDFC Bank"
    ]
  };

  function rec(category, line, fields, status, notes) {
    const prefix = category === "Bank" ? "BANK" : category;
    return {
      evidence_id: prefix + "-" + String(line).padStart(4, "0"),
      category: category,
      source_file: category === "Bank" ? "bank_sample.csv" : category + ".csv",
      source_line: line,
      status: status || "valid",
      fields: fields,
      warnings: (notes && notes.warnings) || [],
      issues: (notes && notes.issues) || []
    };
  }

  const BASE_RECORDS = [
    rec("CDR", 4, { Caller_Number: "9840911223", Called_Number: "9444012345", Call_Date: "2026-12-20", Call_Time: "23:14:10", Duration_Sec: "312", Call_Type: "OUTGOING", IMEI: "356938035643809", Cell_ID: "404-45-1021-881", Operator: "Airtel TN", Case_Tag: "FIR_104_2026" }),
    rec("CDR", 5, { Caller_Number: "9840911223", Called_Number: "9444012345", Call_Date: "2026-12-20", Call_Time: "23:28:45", Duration_Sec: "485", Call_Type: "OUTGOING", IMEI: "356938035643809", Cell_ID: "404-45-1021-881", Operator: "Airtel TN", Case_Tag: "FIR_104_2026" }),
    rec("CDR", 6, { Caller_Number: "9840911223", Called_Number: "9444012345", Call_Date: "2026-12-20", Call_Time: "23:46:02", Duration_Sec: "190", Call_Type: "OUTGOING", IMEI: "356938035643809", Cell_ID: "404-45-1021-882", Operator: "Airtel TN", Case_Tag: "FIR_104_2026" }),
    rec("CDR", 7, { Caller_Number: "9176544321", Called_Number: "9444012345", Call_Date: "2026-12-21", Call_Time: "09:15:00", Duration_Sec: "64", Call_Type: "INCOMING", IMEI: "864219044112233", Cell_ID: "405-86-2044-112", Operator: "Jio TN", Case_Tag: "FIR_104_2026" }),
    rec("CDR", 8, { Caller_Number: "98409XXXXX", Called_Number: "9444012345", Call_Date: "2026-12-20", Call_Time: "", Duration_Sec: "120", Call_Type: "OUTGOING", IMEI: "356938035643809", Cell_ID: "404-45-1021-881", Operator: "Airtel TN", Case_Tag: "FIR_104_2026" }, "warning", { warnings: ["masked_identifier:Caller_Number", "missing_call_time"] }),
    rec("CDR", 9, { Caller_Number: "9840911223", Called_Number: "9003099887", Call_Date: "2026-12-18", Call_Time: "14:12:33", Duration_Sec: "210", Call_Type: "OUTGOING", IMEI: "356938035643809", Cell_ID: "404-45-3011-409", Operator: "Airtel TN", Case_Tag: "FIR_089_2026_CONFLICT" }, "warning", { warnings: ["case_tag_belongs_to_related_case"] }),
    rec("CDR", 10, { Caller_Number: "CORRUPT_ROW_MISSING_COLUMNS", Called_Number: "9444012345" }, "rejected", { issues: ["missing_required_field:Call_Date", "invalid_identifier:Caller_Number", "missing_required_field:IMEI"] }),

    rec("IPDR", 2, { MSISDN: "9840911223", IMEI: "356938035643809", Source_IP: "49.37.214.88", Destination_IP: "142.250.195.46", Session_Start_IST: "2026-12-20 23:10:00", Session_End_IST: "2026-12-20 23:55:12", Bytes_Up: "184200", Bytes_Down: "942100", ISP_Name: "Bharti Airtel Ltd" }),
    rec("IPDR", 3, { MSISDN: "9840911223", IMEI: "356938035643809", Source_IP: "49.37.214.88", Destination_IP: "157.240.22.35", Session_Start_IST: "2026-12-20 23:47:10", Session_End_IST: "2026-12-20 23:51:40", Bytes_Up: "64100", Bytes_Down: "218900", ISP_Name: "Bharti Airtel Ltd" }),
    rec("IPDR", 4, { MSISDN: "9840911223", IMEI: "356938035643809", Source_IP: "103.118.44.19", Destination_IP: "172.67.188.24", Session_Start_IST: "2026-12-20 23:12:05", Session_End_IST: "2026-12-20 23:40:00", Bytes_Up: "92100", Bytes_Down: "410200", ISP_Name: "ACT Fibernet (CONFLICTING_ISP)" }, "warning", { warnings: ["conflict_or_unreadable_marker_present", "conflicting_isp_value"] }),
    rec("IPDR", 5, { MSISDN: "9176544321", IMEI: "864219044112233", Source_IP: "157.49.112.90", Destination_IP: "104.21.44.12", Session_Start_IST: "2026-12-21 09:10:00", Session_End_IST: "2026-12-21 09:20:00", Bytes_Up: "45000", Bytes_Down: "120000", ISP_Name: "Reliance Jio Infocomm Ltd" }),
    rec("IPDR", 6, { MSISDN: "9840911223", IMEI: "356938035643809", Source_IP: "49.37.214.88", Destination_IP: "142.250.195.46", Session_Start_IST: "2026-12-20 23:59:00", Session_End_IST: "2026-12-20 23:30:00", Bytes_Up: "1200", Bytes_Down: "3400", ISP_Name: "Bharti Airtel Ltd" }, "rejected", { issues: ["session_end_before_start"] }),
    rec("IPDR", 7, { MSISDN: "98409XXXXX", IMEI: "356938035643809", Source_IP: "49.37.214.88", Destination_IP: "MISSING_DEST_IP" }, "rejected", { issues: ["missing_required_field:Destination_Port", "invalid_identifier:MSISDN"] }),

    rec("CAF", 2, { Mobile_Number: "9840911223", Subscriber_Name: "Karthikeyan S", Activation_Date: "2026-11-02", Operator: "Bharti Airtel Ltd", Circle: "Tamil Nadu", Status: "ACTIVE", Address: "No 14, Anna Nagar 3rd Street, Chennai 600040", ID_Proof_Type: "Aadhaar", ID_Last4: "8821" }),
    rec("CAF", 3, { Mobile_Number: "9176544321", Subscriber_Name: "Meenakshi Sundaram", Activation_Date: "2025-06-19", Operator: "Reliance Jio Infocomm Ltd", Circle: "Tamil Nadu", Status: "ACTIVE", Address: "Plot 8, KK Nagar, Madurai 625020", ID_Proof_Type: "Voter_ID", ID_Last4: "4410" }),
    rec("CAF", 4, { Mobile_Number: "9444012345", Subscriber_Name: "Ramesh Kumar", Activation_Date: "2021-03-14", Operator: "BSNL Mobile", Circle: "Tamil Nadu", Status: "ACTIVE", Address: "22 Gandhi Road, Tambaram, Chennai 600045", ID_Proof_Type: "Aadhaar", ID_Last4: "1109" }),
    rec("CAF", 5, { Mobile_Number: "98409XXXXX", Subscriber_Name: "UNREADABLE_SMUDGE", Activation_Date: "2026-10-11", Operator: "Bharti Airtel Ltd", Status: "SUSPENDED", ID_Proof_Type: "Aadhaar", ID_Last4: "XXXX" }, "rejected", { issues: ["invalid_identifier:Mobile_Number"], warnings: ["partially_illegible_caf"] }),
    rec("CAF", 6, { Mobile_Number: "9003099887", Subscriber_Name: "Prakash Raj", Activation_Date: "2024-08-22", Operator: "Vodafone Idea Ltd", Circle: "Tamil Nadu", Status: "ACTIVE", Address: "19 Cross Cut Road, Coimbatore 641012", ID_Proof_Type: "PAN", ID_Last4: "992A" }),
    rec("CAF", 7, { Mobile_Number: "9840911223", Subscriber_Name: "Karthikeyan S (DUPLICATE_CONFLICT)", Activation_Date: "2026-11-02", Operator: "Reliance Jio Infocomm Ltd", Circle: "Tamil Nadu", Status: "CONFLICT_ISP", Address: "Old Address - Salem 636001", ID_Proof_Type: "Aadhaar", ID_Last4: "8821" }, "warning", { warnings: ["conflict_or_unreadable_marker_present", "multiple_caf_candidates"] }),

    rec("Bank", 2, { Txn_Date: "2026-12-20", Txn_Time_IST: "23:49:18", Account_Holder: "Ramesh Kumar (Victim)", Linked_Mobile: "9444012345", Counterparty_Account: "501004829104", UTR_Number: "HDFC0004928173", Txn_Type: "DEBIT", Amount_INR: "185000.00", Bank_Name: "State Bank of India" }),
    rec("Bank", 3, { Txn_Date: "2026-12-20", Txn_Time_IST: "23:49:19", Account_Holder: "Karthikeyan S", Linked_Mobile: "9840911223", Counterparty_Account: "30918273645", UTR_Number: "HDFC0004928173", Txn_Type: "CREDIT", Amount_INR: "185000.00", Bank_Name: "HDFC Bank" }),
    rec("Bank", 4, { Txn_Date: "2026-12-20", Txn_Time_IST: "23:54:02", Account_Holder: "Karthikeyan S", Linked_Mobile: "9840911223", Counterparty_Account: "918273645501", UTR_Number: "HDFC0004928991", Txn_Type: "DEBIT", Amount_INR: "180000.00", Bank_Name: "HDFC Bank" }),
    rec("Bank", 5, { Txn_Date: "2026-12-21", Txn_Time_IST: "10:05:00", Account_Holder: "Karthikeyan S", Linked_Mobile: "9840911223", Counterparty_Account: "UNKNOWN_ACC", UTR_Number: "", Txn_Type: "CREDIT", Amount_INR: "45000.00", Bank_Name: "HDFC Bank" }, "warning", { warnings: ["missing_utr_number"] }),
    rec("Bank", 7, { Txn_Date: "2026-12-21", Txn_Time_IST: "14:15:10", Account_Holder: "Karthikeyan S", Linked_Mobile: "98409XXXXX", UTR_Number: "MISSING_AMT_ROW", Txn_Type: "DEBIT" }, "rejected", { issues: ["missing_required_field:Amount_INR", "invalid_identifier:Linked_Mobile"] })
  ];

  const FILES = {
    "CASE-FIR-104-2026": [
      { file_id: "F-CDR-104", name: "CDR.csv", path: "CASE_FOLDER_FIR_104_2026/CDR/CDR.csv", category: "CDR", size: 1035, imported_at: "2026-12-26T09:20:00+05:30", import_status: "Inventory recorded", integrity_status: "Hash recorded · not independently verified", processing_status: "Parsed (IO-confirmed, simulated)", sha256: "503d57ba…bb80635", source_ref: "data/samples/CDR.csv", preview: FILE_PREVIEWS["CDR.csv"], detected_by: "filename + header" },
      { file_id: "F-IPDR-104", name: "IPDR.csv", path: "CASE_FOLDER_FIR_104_2026/IPDR/IPDR.csv", category: "IPDR", size: 888, imported_at: "2026-12-26T09:20:00+05:30", import_status: "Inventory recorded", integrity_status: "Hash recorded · not independently verified", processing_status: "Parsed (IO-confirmed, simulated)", sha256: "092be0cf…410ed1ea0", source_ref: "data/samples/IPDR.csv", preview: FILE_PREVIEWS["IPDR.csv"], detected_by: "filename + header" },
      { file_id: "F-CAF-104", name: "CAF.csv", path: "CASE_FOLDER_FIR_104_2026/CAF/CAF.csv", category: "CAF", size: 966, imported_at: "2026-12-26T09:20:00+05:30", import_status: "Inventory recorded", integrity_status: "Hash recorded · not independently verified", processing_status: "Parsed (IO-confirmed, simulated)", sha256: "a15f0887…ab31", source_ref: "data/samples/CAF.csv", preview: FILE_PREVIEWS["CAF.csv"], detected_by: "filename + header" },
      { file_id: "F-BANK-104", name: "bank_sample.csv", path: "CASE_FOLDER_FIR_104_2026/Bank_Statements/bank_sample.csv", category: "Bank statement", size: 712, imported_at: "2026-12-26T09:20:00+05:30", import_status: "Inventory recorded", integrity_status: "Hash recorded · not independently verified", processing_status: "Parsed (IO-confirmed, simulated)", sha256: "b41e77c9…6d02", source_ref: "data/Bank_Statements/bank_sample.csv", preview: FILE_PREVIEWS["bank_sample.csv"], detected_by: "filename + header" },
      { file_id: "F-PDF-104", name: "caf_sample.pdf", path: "CASE_FOLDER_FIR_104_2026/CAF/caf_sample.pdf", category: "Scanned CAF (PDF)", size: 18432, imported_at: "2026-12-26T09:20:00+05:30", import_status: "Inventory recorded", integrity_status: "Not checked", processing_status: "Not parsed — OCR unavailable in prototype", sha256: "not computed", source_ref: "data/CAF/caf_sample.pdf", preview: ["[Scanned PDF attachment — sample placeholder]", "No OCR or PDF parsing is performed in this prototype.", "Original file is preserved read-only."], detected_by: "extension" }
    ]
  };

  function filesForCase(caseId) {
    if (FILES[caseId]) return FILES[caseId];
    const short = caseId.replace("CASE-FIR-", "").replace("-2026", "");
    return [
      { file_id: "F-CDR-" + short, name: "CDR.csv", path: "CASE_FOLDER_FIR_" + short + "_2026/CDR/CDR.csv", category: "CDR", size: 1035, imported_at: "2026-12-24T11:10:00+05:30", import_status: "Inventory recorded", integrity_status: "Hash recorded · not independently verified", processing_status: caseId === "CASE-FIR-041-2026" ? "Parsed (IO-confirmed, simulated)" : "Parsed (IO-confirmed, simulated)", sha256: "503d57ba…bb80635", source_ref: "data/samples/CDR.csv", preview: FILE_PREVIEWS["CDR.csv"], detected_by: "filename + header" },
      { file_id: "F-IPDR-" + short, name: "IPDR.csv", path: "CASE_FOLDER_FIR_" + short + "_2026/IPDR/IPDR.csv", category: "IPDR", size: 888, imported_at: "2026-12-24T11:10:00+05:30", import_status: "Inventory recorded", integrity_status: "Hash recorded · not independently verified", processing_status: "Parsed (IO-confirmed, simulated)", sha256: "092be0cf…410ed1ea0", source_ref: "data/samples/IPDR.csv", preview: FILE_PREVIEWS["IPDR.csv"], detected_by: "filename + header" },
      { file_id: "F-CAF-" + short, name: "CAF.csv", path: "CASE_FOLDER_FIR_" + short + "_2026/CAF/CAF.csv", category: "CAF", size: 966, imported_at: "2026-12-24T11:10:00+05:30", import_status: "Inventory recorded", integrity_status: "Hash recorded · not independently verified", processing_status: "Parsed (IO-confirmed, simulated)", sha256: "a15f0887…ab31", source_ref: "data/samples/CAF.csv", preview: FILE_PREVIEWS["CAF.csv"], detected_by: "filename + header" }
    ];
  }

  const ANALYSIS = {
    "CASE-FIR-104-2026": {
      profiles: [
        { identifier: "9840911223", role: "Observed caller / data session MSISDN", sources: "CDR-0004, IPDR-0002", classification: "Observed record", note: "CAF candidates conflict (CAF-0002 vs CAF-0007); identity not established." },
        { identifier: "9444012345", role: "Most frequent called number in sample CDR", sources: "CDR-0004…0008, CAF-0004", classification: "Observed record", note: "Listed as victim number in bank_sample.csv L2; requires IO assessment." },
        { identifier: "98409XXXXX", role: "Masked caller identifier", sources: "CDR-0008, CAF-0005", classification: "Unverified lead", note: "Masked identifier cannot be exact-matched; smudged CAF scan rejected." }
      ],
      rankings: [
        { identifier: "9444012345", calls: 5, duration: "1,261 s", share: 71, kind: "Observed record", src: "CDR-0004…0008" },
        { identifier: "9003099887", calls: 1, duration: "210 s", share: 14, kind: "Possible association", src: "CDR-0009" },
        { identifier: "9840911223", calls: 0, duration: "—", share: 0, kind: "Observed record", src: "CDR-0004…0006" }
      ],
      patterns: [
        { label: "23:10–23:59 IST cluster", count: 6, detail: "CDR calls + IPDR sessions on 2026-12-20", src: "CDR-0004…0006, IPDR-0002…0004", kind: "Observed record" },
        { label: "09:10–09:20 IST session", count: 2, detail: "Second IMEI observed with 9444012345", src: "CDR-0007, IPDR-0005", kind: "Observed record" },
        { label: " ₹1,85,000 UPI debit/credit pair", count: 2, detail: "Same UTR in consecutive rows (23:49:18 / 23:49:19)", src: "BANK-0002, BANK-0003", kind: "IO-reviewed finding" },
        { label: "Conflicting ISP label", count: 1, detail: "ACT Fibernet marker in Airtel IMEI sessions", src: "IPDR-0004", kind: "Unverified lead" }
      ],
      timeline: [
        { time: "2026-12-20 23:10:00 IST", event: "IPDR session begins for 9840911223 (IMEI 356938035643809)", src: "IPDR-0002", kind: "Observed record" },
        { time: "2026-12-20 23:14:10 IST", event: "Outgoing call 9840911223 → 9444012345 (312 s)", src: "CDR-0004", kind: "Observed record" },
        { time: "2026-12-20 23:28:45 IST", event: "Outgoing call 9840911223 → 9444012345 (485 s)", src: "CDR-0005", kind: "Observed record" },
        { time: "2026-12-20 23:46:02 IST", event: "Outgoing call 9840911223 → 9444012345 (190 s)", src: "CDR-0006", kind: "Observed record" },
        { time: "2026-12-20 23:49:18 IST", event: "UPI debit ₹1,85,000 from victim account (UTR HDFC0004928173)", src: "BANK-0002", kind: "IO-reviewed finding" },
        { time: "2026-12-20 23:49:19 IST", event: "Matching UPI credit ₹1,85,000 to account linked to 9840911223", src: "BANK-0003", kind: "Possible association" },
        { time: "2026-12-20 23:54:02 IST", event: "Outward debit ₹1,80,000 from recipient account", src: "BANK-0004", kind: "Possible association" },
        { time: "2026-12-21 09:15:00 IST", event: "Incoming call from 9176544321 to 9444012345", src: "CDR-0007", kind: "Observed record" }
      ],
      ipdr: [
        { pair: "CDR-0004 ↔ IPDR-0002", basis: "Shared IMEI + 30-min timestamp window", kind: "Possible association", detail: "Session 23:10:00–23:55:12 overlaps call 23:14:10." },
        { pair: "CDR-0005 ↔ IPDR-0003", basis: "Shared IMEI + overlapping window", kind: "Possible association", detail: "Session 23:47:10–23:51:40 overlaps call 23:28:45 (+30 min tolerance only)." },
        { pair: "IPDR-0004", basis: "Conflicting ISP marker", kind: "Unverified lead", detail: "Requires operator confirmation; not proof of tampering." }
      ],
      financial: [
        { indicator: "UTR HDFC0004928173 appears in debit and credit rows within 1 second", amount: "₹1,85,000", kind: "IO-reviewed finding", src: "BANK-0002, BANK-0003" },
        { indicator: "Rapid outward debit after credit", amount: "₹1,80,000", kind: "Possible association", src: "BANK-0004" },
        { indicator: "Credit with blank UTR / unknown counterparty", amount: "₹45,000", kind: "Unverified lead", src: "BANK-0005" }
      ],
      relationships: [
        { from: "9444012345", to: "9840911223", basis: "5 observed calls + UTR-linked credit", kind: "Possible association", src: "CDR-0004…0006, BANK-0003" },
        { from: "9840911223", to: "IMEI 356938035643809", basis: "CDR + IPDR shared device identifier", kind: "Observed record", src: "CDR-0004, IPDR-0002" },
        { from: "9840911223", to: "CAF-CAND-1 / CAF-CAND-2", basis: "Conflicting CAF rows for same number", kind: "Unverified lead", src: "CAF-0002, CAF-0007" }
      ]
    }
  };

  function genericAnalysis(caseId) {
    return {
      profiles: [
        { identifier: CASES.find(c => c.case_id === caseId).focus_phone, role: "Focus phone noted on case record", sources: "Case metadata · sample CDR/CAF", classification: "Unverified lead", note: "Correlations shown below are from shared sample identifiers only; IO assessment is required." }
      ],
      rankings: [
        { identifier: "9444012345", calls: 5, duration: "1,261 s", share: 71, kind: "Observed record", src: "CDR-0004…0008" },
        { identifier: "9003099887", calls: 1, duration: "210 s", share: 14, kind: "Possible association", src: "CDR-0009" }
      ],
      patterns: [
        { label: "Evening call cluster", count: 3, detail: "23:14–23:46 IST on 2026-12-20", src: "CDR-0004…0006", kind: "Observed record" },
        { label: "Masked / conflict markers", count: 3, detail: "Rejected or warning rows preserved with source line", src: "CDR-0008, IPDR-0007, CAF-0005", kind: "Unverified lead" }
      ],
      timeline: [
        { time: "2026-12-20 23:14:10 IST", event: "Outgoing call 9840911223 → 9444012345 (312 s)", src: "CDR-0004", kind: "Observed record" },
        { time: "2026-12-20 23:49:18 IST", event: "UPI debit ₹1,85,000 in bank sample", src: "BANK-0002", kind: "Possible association" },
        { time: "2026-12-21 09:15:00 IST", event: "Incoming call 9176544321 → 9444012345", src: "CDR-0007", kind: "Observed record" }
      ],
      ipdr: [{ pair: "CDR-0004 ↔ IPDR-0002", basis: "Shared IMEI + timestamp window", kind: "Possible association", detail: "Shared identifier only; not proof of identity or conduct." }],
      financial: [{ indicator: "UTR HDFC0004928173 across two rows", amount: "₹1,85,000", kind: "Possible association", src: "BANK-0002, BANK-0003" }],
      relationships: [{ from: "9840911223", to: "IMEI 356938035643809", basis: "Shared device identifier", kind: "Observed record", src: "CDR-0004, IPDR-0002" }]
    };
  }

  const DOCUMENT_TEMPLATES = [
    { id: "TPL-OPS", name: "Operator record request (notice)", type: "Official letter", desc: "Sample CAF/CDR verification request — reviewable draft only, never sent.", source_hint: "CAF + CDR bound records" },
    { id: "TPL-BANK", name: "Bank UTR trace request", type: "Official letter", desc: "Sample request referencing UTR numbers from bank statement rows.", source_hint: "BANK-0002…0004" },
    { id: "TPL-EMAIL", name: "Internal coordination email", type: "Email draft", desc: "Sample internal note for another IO; no outbound mail is configured.", source_hint: "Case overview" },
    { id: "TPL-REPORT", name: "Evidence summary report", type: "Generated report", desc: "Sample structured summary with source references and claim labels.", source_hint: "CDR + IPDR + CAF" }
  ];

  const DOCUMENTS = {
    "CASE-FIR-104-2026": [
      {
        document_id: "DOC-SAMPLE-104-01", document_type: "Notice draft", title: "Sample notice draft for 9840911223",
        status: "awaiting_io_review", version: 1, created_at: "2026-12-27T10:15:00+05:30", updated_at: "2026-12-27T10:15:00+05:30",
        created_by: "IO-01", source_ids: ["CDR-0004", "CDR-0005", "IPDR-0002", "CAF-0002", "BANK-0003"],
        recipient: { candidate_id: "CAF-CAND-1", subscriber_name: "Karthikeyan S", operator: "Bharti Airtel Ltd" },
        body: "DRAFT NOTICE — SIMULATED TEMPLATE (NOT LEGALLY VALID, NOT SENT)\n\nCase reference: CASE-FIR-104-2026\nFIR reference: FIR_104_2026\nPrepared for IO review by: IO-01\nRecipient candidate: Karthikeyan S (CAF-0002, Bharti Airtel Ltd)\n\nSubject: Request for records associated with identifier 9840911223\n\nThis is a locally generated sample draft based on the case-bound evidence references listed below. It has NOT been sent to any operator or person, and its legal validity has NOT been established.\n\nSource evidence references:\n  - CDR-0004, CDR-0005, IPDR-0002, CAF-0002, BANK-0003",
        versions: [{ version: 1, status: "awaiting_io_review", edited_by: "IO-01", edited_at: "2026-12-27T10:15:00+05:30", note: "Initial sample draft" }],
        sent: false, legally_valid: false, simulated: true
      },
      {
        document_id: "DOC-SAMPLE-104-02", document_type: "Generated report", title: "Sample CDR / IPDR correlation summary",
        status: "approved (IO-reviewed sample)", version: 2, created_at: "2026-12-26T16:40:00+05:30", updated_at: "2026-12-26T17:05:00+05:30",
        created_by: "IO-01", source_ids: ["CDR-0004", "CDR-0005", "CDR-0006", "IPDR-0002", "IPDR-0003"],
        body: "SAMPLE REPORT — SIMULATED (NOT AN OFFICIAL FINDING)\n\nObserved records: 3 outgoing calls from 9840911223 to 9444012345 on 2026-12-20 between 23:14:10 and 23:46:02 IST.\nPossible association: Shared IMEI 356938035643809 with IPDR-0002 / IPDR-0003 sessions in the same evening window.\nUnverified lead: Conflicting ISP marker in IPDR-0004.\n\nCaveat: A shared identifier does not prove identity or wrongdoing. IO assessment required.\nSources: CDR-0004, CDR-0005, CDR-0006, IPDR-0002, IPDR-0003, IPDR-0004",
        versions: [
          { version: 1, status: "awaiting_io_review", edited_by: "IO-01", edited_at: "2026-12-26T16:40:00+05:30", note: "Initial sample report" },
          { version: 2, status: "approved (IO-reviewed sample)", edited_by: "IO-02", edited_at: "2026-12-26T17:05:00+05:30", note: "Caveat clarified" }
        ],
        sent: false, legally_valid: false, simulated: true
      },
      {
        document_id: "DOC-SAMPLE-104-03", document_type: "Email draft", title: "Sample internal coordination email — UTR check",
        status: "awaiting_io_review", version: 1, created_at: "2026-12-27T09:50:00+05:30", updated_at: "2026-12-27T09:50:00+05:30",
        created_by: "IO-01", source_ids: ["BANK-0002", "BANK-0003", "BANK-0004"],
        body: "SAMPLE EMAIL DRAFT — NOT SENT\n\nTo: [Internal IO review queue — not configured]\nSubject: UTR verification request — CASE-FIR-104-2026\n\nPlease review UTR HDFC0004928173 across BANK-0002 and BANK-0003 and the subsequent debit in BANK-0004. This draft is simulated and no email has been transmitted.\nSources: BANK-0002, BANK-0003, BANK-0004",
        versions: [{ version: 1, status: "awaiting_io_review", edited_by: "IO-01", edited_at: "2026-12-27T09:50:00+05:30", note: "Initial sample draft" }],
        sent: false, legally_valid: false, simulated: true
      }
    ]
  };

  const ACTIVITY = [
    { event_id: "EVT-0001", case_id: "CASE-FIR-104-2026", actor: "S. Meera (ADMIN-01)", timestamp: "2026-12-26T09:15:00+05:30", action: "login", outcome: "success", details: "Mock Administrator signed in" },
    { event_id: "EVT-0002", case_id: "CASE-FIR-104-2026", actor: "S. Meera (ADMIN-01)", timestamp: "2026-12-26T09:16:00+05:30", action: "case_creation", outcome: "created", details: "Created CASE-FIR-104-2026; assigned IO-01" },
    { event_id: "EVT-0003", case_id: "CASE-FIR-104-2026", actor: "R. Anitha (IO-01)", timestamp: "2026-12-26T09:18:00+05:30", action: "login", outcome: "success", details: "Mock IO signed in" },
    { event_id: "EVT-0004", case_id: "CASE-FIR-104-2026", actor: "R. Anitha (IO-01)", timestamp: "2026-12-26T09:19:00+05:30", action: "case_access", outcome: "opened", details: "Opened CASE-FIR-104-2026" },
    { event_id: "EVT-0005", case_id: "CASE-FIR-104-2026", actor: "R. Anitha (IO-01)", timestamp: "2026-12-26T09:20:00+05:30", action: "folder_assignment", outcome: "recorded", details: "CASE_FOLDER_FIR_104_2026 bound to case" },
    { event_id: "EVT-0006", case_id: "CASE-FIR-104-2026", actor: "ARAN (simulated)", timestamp: "2026-12-26T09:21:00+05:30", action: "evidence_inventory", outcome: "5 files detected", details: "CDR, IPDR, CAF, Bank statement, scanned PDF" },
    { event_id: "EVT-0007", case_id: "CASE-FIR-104-2026", actor: "R. Anitha (IO-01)", timestamp: "2026-12-26T09:24:00+05:30", action: "evidence_parsing", outcome: "IO-confirmed (simulated)", details: "4 CSV files selected; Gate 1 simulated pass with warnings; 5 rejected rows preserved" },
    { event_id: "EVT-0008", case_id: "CASE-FIR-104-2026", actor: "ARAN (simulated)", timestamp: "2026-12-26T16:40:00+05:30", action: "analysis", outcome: "completed in simulation", details: "Number profiles, call patterns and shared-identifier links compiled" },
    { event_id: "EVT-0009", case_id: "CASE-FIR-104-2026", actor: "ARAN (simulated)", timestamp: "2026-12-26T17:02:00+05:30", action: "agent_action", outcome: "awaiting_io_review", details: "Tool generate_notice_draft proposed; high-risk; IO approval required" },
    { event_id: "EVT-0010", case_id: "CASE-FIR-104-2026", actor: "IO-02 (K. Selvam)", timestamp: "2026-12-26T17:05:00+05:30", action: "io_approval", outcome: "approved sample", details: "DOC-SAMPLE-104-02 reviewed; notice_sent=false" },
    { event_id: "EVT-0011", case_id: "CASE-FIR-104-2026", actor: "R. Anitha (IO-01)", timestamp: "2026-12-27T10:15:00+05:30", action: "document_creation", outcome: "awaiting_io_review", details: "DOC-SAMPLE-104-01 sample notice draft; not sent" },
    { event_id: "EVT-0012", case_id: "CASE-FIR-104-2026", actor: "R. Anitha (IO-01)", timestamp: "2026-12-27T10:42:00+05:30", action: "export", outcome: "sample_only", details: "Exported sample evidence summary JSON (fictional)" },
    { event_id: "EVT-0013", case_id: "CASE-FIR-089-2026", actor: "K. Selvam (IO-02)", timestamp: "2026-12-26T17:20:00+05:30", action: "analysis", outcome: "completed in simulation", details: "Conflicting CAF candidate flagged for IO clarification" },
    { event_id: "EVT-0014", case_id: "CASE-FIR-062-2026", actor: "R. Anitha (IO-01)", timestamp: "2026-12-25T16:08:00+05:30", action: "agent_action", outcome: "completed in simulation", details: "Shared IMEI correlation; tool correlate_cdr_ipdr (low risk)" },
    { event_id: "EVT-0015", case_id: "CASE-FIR-041-2026", actor: "K. Selvam (IO-02)", timestamp: "2026-12-10T18:45:00+05:30", action: "case_update", outcome: "completed", details: "Case marked completed in sample audit trail" }
  ];

  const NOTIFICATIONS = [
    { id: "N1", time: "2026-12-27 10:15 IST", text: "Sample notice draft DOC-SAMPLE-104-01 awaits IO review (not sent).", case_id: "CASE-FIR-104-2026", unread: true },
    { id: "N2", time: "2026-12-26 09:24 IST", text: "Gate 1 (simulated): 5 rejected rows and 4 warning markers preserved in sample CSVs.", case_id: "CASE-FIR-104-2026", unread: true },
    { id: "N3", time: "2026-12-26 17:20 IST", text: "CASE-FIR-089-2026: conflicting CAF candidates require IO clarification.", case_id: "CASE-FIR-089-2026", unread: true }
  ];

  const MEMORY = {
    "CASE-FIR-104-2026": {
      summary: "Case CASE-FIR-104-2026 has 3 case-isolated memory slices. Focus phone 9444012345; sample CDR/IPDR/CAF/Bank extracts IO-confirmed. Conflicting CAF candidates for 9840911223 remain unresolved.",
      slices: [
        { id: "MEM-104-01", type: "workflow_summary", time: "2026-12-26 16:45 IST", content: "Simulated workflow: correlate_cdr_ipdr on 9840911223 completed; shared IMEI 356938035643809.", sources: ["CDR-0004", "IPDR-0002"] },
        { id: "MEM-104-02", type: "review_status", time: "2026-12-26 17:05 IST", content: "IO-02 reviewed sample report DOC-SAMPLE-104-02; caveats retained; nothing sent.", sources: ["CDR-0005"] },
        { id: "MEM-104-03", type: "evidence_reference", time: "2026-12-27 10:15 IST", content: "Notice draft prepared for 9840911223; recipient clarification pending (2 CAF candidates).", sources: ["CAF-0002", "CAF-0007"] }
      ],
      last_updated: "2026-12-27T10:15:00+05:30"
    },
    "CASE-FIR-089-2026": {
      summary: "Case CASE-FIR-089-2026 has 1 case-isolated memory slice. Focus phone 9003099887; conflicting subscriber records noted.",
      slices: [
        { id: "MEM-089-01", type: "case_note", time: "2026-12-26 17:20 IST", content: "CAF candidate ambiguity for 9840911223; IO clarification required before any draft.", sources: ["CAF-0002", "CAF-0007"] }
      ],
      last_updated: "2026-12-26T17:20:00+05:30"
    },
    "CASE-FIR-062-2026": {
      summary: "Case CASE-FIR-062-2026 has 1 case-isolated memory slice. Shared device identifier observed across sample CDR and IPDR.",
      slices: [
        { id: "MEM-062-01", type: "workflow_summary", time: "2026-12-25 16:08 IST", content: "Simulated correlate_cdr_ipdr completed (low risk); shared IMEI only, no identity conclusion.", sources: ["CDR-0004", "IPDR-0002"] }
      ],
      last_updated: "2026-12-25T16:08:00+05:30"
    },
    "CASE-FIR-041-2026": {
      summary: "No episodic memory recorded for case CASE-FIR-041-2026 beyond its archived sample audit trail.",
      slices: [],
      last_updated: "2026-12-10T18:45:00+05:30"
    }
  };

  const TOOL_POLICY = [
    { tool: "search_case_evidence", risk: "low", approval: false, purpose: "Look up bound evidence records for an exact phone identifier." },
    { tool: "correlate_cdr_ipdr", risk: "low", approval: false, purpose: "Link CDR and IPDR/CAF rows using observed shared identifiers." },
    { tool: "retrieve_case_memory", risk: "low", approval: false, purpose: "Read case-scoped episodic memory slices only." },
    { tool: "find_subscriber_details", risk: "medium", approval: true, purpose: "Retrieve CAF candidate records for a phone identifier (no identity conclusion)." },
    { tool: "generate_notice_draft", risk: "high", approval: true, purpose: "Populate a sample notice template for IO review; never sends." }
  ];
  const FORBIDDEN_TOOLS = ["send_notice", "export_sensitive_data", "modify_official_record", "delete_evidence", "access_cross_case_memory"];

  const GATES = {
    gate_1_sanity: {
      label: "Gate 1 · Evidence", short: "Evidence",
      description: "Runs before evidence processing. Verifies file type, readability, expected columns, record validity, original-file preservation, hash status and source references.",
      checks: [
        ["File type & extension", "CSV accepted; scanned PDF inventory only", "simulated_pass"],
        ["Readability & CSV format", "Readable sample extracts", "simulated_pass"],
        ["Expected fields / columns", "Required columns present", "simulated_pass"],
        ["Record validity", "5 rejected rows preserved with source lines", "simulated_warn"],
        ["Original-file preservation", "Read-only preview; no writes", "simulated_pass"],
        ["SHA-256 hash status", "Digest recorded in sample binding; not independently verified in browser", "awaiting_review"],
        ["Source references", "file:line recorded for every row", "simulated_pass"]
      ]
    },
    gate_2_action: {
      label: "Gate 2 · Action", short: "Action",
      description: "Runs before a tool executes. Checks active case, user permissions, allowed tool, parameters, risk classification, timeout, retry budget and required IO approval.",
      checks: [
        ["Active case match", "Case context confirmed", "simulated_pass"],
        ["User permissions", "IO role permitted; Admin restricted from agent execution", "simulated_pass"],
        ["Allowed tool / forbidden list", "Whitelist enforced; forbidden tools blocked", "simulated_pass"],
        ["Tool parameters", "Required arguments validated; sensitive values masked in trace", "simulated_pass"],
        ["Risk classification", "low / medium / high recorded", "simulated_pass"],
        ["Timeout & retry budget", "2.0 s timeout · 3 attempts · 3 cycles (simulated)", "simulated_pass"],
        ["Human approval", "Required for medium / high risk", "awaiting_review"]
      ]
    },
    gate_3_closure: {
      label: "Gate 3 · Result", short: "Result",
      description: "Runs before a result or document is accepted. Checks output structure, required fields, evidence references, factual claim support, audit event and acceptance / rejection.",
      checks: [
        ["Output structure & required fields", "Structured result object assembled", "simulated_pass"],
        ["Evidence references", "Every source ID belongs to the active case", "simulated_pass"],
        ["Factual claim support", "Supported claims carry case-bound source IDs", "simulated_pass"],
        ["Audit event", "Written to visible case activity history", "simulated_pass"],
        ["Result acceptance or rejection", "Awaiting IO review for consequential output", "awaiting_review"]
      ]
    }
  };

  const ADMIN = {
    users: [
      { id: "IO-01", username: "io (demo)", name: "R. Anitha", role: "IO", status: "Active · mock", created: "2026-11-01", note: "Assigned to CASE-FIR-104-2026, CASE-FIR-062-2026" },
      { id: "IO-02", username: "io2 (demo)", name: "K. Selvam", role: "IO", status: "Active · mock", created: "2026-11-01", note: "Assigned to CASE-FIR-089-2026, CASE-FIR-041-2026" },
      { id: "ADMIN-01", username: "admin (demo)", name: "S. Meera", role: "Admin", status: "Active · mock", created: "2026-10-15", note: "Account administration and audit view only" }
    ],
    config: [
      ["Agent runtime", "Simulated deterministic ReAct sequence · no LLM connected"],
      ["Tool calling", "Simulated catalogue · no external police systems"],
      ["Gate 1 / 2 / 3", "Simulated UI checks · backend Python gates available separately"],
      ["Evidence storage", "Read-only sample fixtures · original files never modified"],
      ["Persistence", "Browser session for demo state; UI preferences only in localStorage"],
      ["Backend endpoint", "http://127.0.0.1:8000/health (optional connection via Settings)"],
      ["Policy versions", "aran-action-gate-1.0 · aran-closure-gate-1.0"],
      ["Communication", "No notice or email transmission is configured"]
    ]
  };

  window.ARAN_MOCK = {
    meta: {
      product: "ARAN (அரண்)",
      descriptor: "INVESTIGATIVE WORKBENCH",
      disclaimer: "Synthetic demonstration data only. No real police-system access, no LLM inference, no real tool execution and no external communication.",
      policyNote: "All gate results shown in this frontend are simulated; a recorded hash is not an independent cryptographic verification."
    },
    USERS,
    USERS_BY_ID: {
      "IO-01": USERS.io, "IO-02": USERS.io2, "ADMIN-01": USERS.admin
    },
    CASES, BASE_RECORDS, FILES, filesForCase, ANALYSIS, genericAnalysis,
    DOCUMENT_TEMPLATES, DOCUMENTS, ACTIVITY, NOTIFICATIONS, MEMORY,
    TOOL_POLICY, FORBIDDEN_TOOLS, GATES, ADMIN
  };
})();
