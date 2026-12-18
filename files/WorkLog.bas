Attribute VB_Name = "WorkLog"
Option Explicit

' =========================================================
' 작업메모 시트의 내용을 읽어서 작업일지 시트를 만드는 매크로
' 가상 회사 「온보딩산업」 생산1팀 교육용
' =========================================================

Sub MakeWorkLog()
    Dim m As Worksheet, w As Worksheet
    Set m = ThisWorkbook.Worksheets("작업메모")
    Set w = ThisWorkbook.Worksheets("작업일지")

    ' 1. 꼭 필요한 칸이 비었는지 확인해요
    Dim need As Variant, i As Long, missing As String
    need = Array(2, 3, 4, 5, 6, 7)   ' 날짜, 근무조, 라인, 제품, 목표 수량, 생산 수량
    For i = LBound(need) To UBound(need)
        If Trim(CStr(m.Cells(need(i), 2).Value)) = "" Then
            missing = missing & "- " & m.Cells(need(i), 1).Value & vbLf
        End If
    Next i
    If missing <> "" Then
        MsgBox "작업메모에서 다음 칸이 비어 있어요." & vbLf & missing, vbExclamation, "작업일지 만들기"
        Exit Sub
    End If
    If Not IsDate(m.Range("B2").Value) Then
        MsgBox "날짜를 2026-12-21 처럼 적어 주세요.", vbExclamation, "작업일지 만들기"
        Exit Sub
    End If
    If Not IsNumeric(m.Range("B6").Value) Or Not IsNumeric(m.Range("B7").Value) Then
        MsgBox "목표 수량과 생산 수량은 숫자만 적어 주세요.", vbExclamation, "작업일지 만들기"
        Exit Sub
    End If

    ' 2. 숫자를 계산해요
    Dim d As Date, dayName As String
    d = CDate(m.Range("B2").Value)
    dayName = Choose(Weekday(d), "일", "월", "화", "수", "목", "금", "토")

    Dim target As Double, made As Double, bad As Double, rate As Double
    target = CDbl(m.Range("B6").Value)
    made = CDbl(m.Range("B7").Value)
    bad = Application.WorksheetFunction.Sum(m.Range("B8:B10"))
    If target <= 0 Then
        MsgBox "목표 수량은 0보다 커야 해요.", vbExclamation, "작업일지 만들기"
        Exit Sub
    End If
    rate = made / target

    ' 설비가 멈춘 시간을 분으로 계산해요
    Dim stopText As String, stopMin As Long
    If Trim(CStr(m.Range("B11").Value)) <> "" And Trim(CStr(m.Range("B12").Value)) <> "" Then
        stopMin = CLng(Round((CDbl(m.Range("B12").Value) - CDbl(m.Range("B11").Value)) * 24 * 60, 0))
        If stopMin < 0 Then
            MsgBox "설비가 멈춘 끝 시각이 시작 시각보다 빨라요. 시간을 확인해 주세요.", vbExclamation, "작업일지 만들기"
            Exit Sub
        End If
        stopText = Format(m.Range("B11").Value, "hh:mm") & "~" & Format(m.Range("B12").Value, "hh:mm") & " (" & stopMin & "분)"
    Else
        stopText = "없음"
    End If

    ' 3. 작업일지 시트를 지우고 새로 써요
    w.Cells.Clear
    w.Columns("A").ColumnWidth = 18
    w.Columns("B").ColumnWidth = 62

    w.Range("A1").Value = "작업일지"
    w.Range("A1").Font.Size = 18
    w.Range("A1").Font.Bold = True
    w.Range("A2").Value = "가상 회사 「온보딩산업」 생산1팀"
    w.Range("A2").Font.Color = RGB(107, 114, 128)

    Dim r As Long
    r = 4
    PutSection w, r, "기본 정보": r = r + 1
    PutRow w, r, "날짜", Format(d, "yyyy-mm-dd") & " (" & dayName & ")": r = r + 1
    PutRow w, r, "근무조", m.Range("B3").Value: r = r + 1
    PutRow w, r, "라인과 제품", m.Range("B4").Value & ", " & m.Range("B5").Value: r = r + 2

    PutSection w, r, "생산 실적": r = r + 1
    PutRow w, r, "목표", Format(target, "#,##0") & "개": r = r + 1
    PutRow w, r, "생산", Format(made, "#,##0") & "개": r = r + 1
    PutRow w, r, "불량", Format(bad, "#,##0") & "개 (긁힘 " & Val(m.Range("B8").Value) & ", 찍힘 " & Val(m.Range("B9").Value) & ", 이물 " & Val(m.Range("B10").Value) & ")": r = r + 1
    PutRow w, r, "달성률", Format(rate, "0.0%") & " (생산 ÷ 목표)": r = r + 2

    PutSection w, r, "설비 특이사항": r = r + 1
    PutRow w, r, "멈춘 시간", stopText: r = r + 1
    PutRow w, r, "멈춘 설비", m.Range("B13").Value: r = r + 1
    PutRow w, r, "메모 내용", m.Range("B14").Value: r = r + 1
    PutRow w, r, "조치", m.Range("B15").Value: r = r + 1
    PutRow w, r, "원인", "확인 필요 (메모에 적힌 내용만 옮겼어요)": r = r + 1
    PutRow w, r, "기타", m.Range("B16").Value: r = r + 2

    PutSection w, r, "내일 할 일": r = r + 1
    PutRow w, r, "1", m.Range("B17").Value: r = r + 1
    PutRow w, r, "2", m.Range("B18").Value: r = r + 2

    PutRow w, r, "작성자", m.Range("B19").Value: r = r + 1
    PutRow w, r, "만든 시각", Format(Now, "yyyy-mm-dd hh:mm")

    w.Activate
    w.Range("A1").Select

    ' 4. 마지막 확인을 알려 줘요
    MsgBox "작업일지를 만들었어요." & vbLf & _
           "보내기 전에 숫자, 시간, 설비 이름을 작업메모와 한 번 더 맞춰 보세요.", vbInformation, "작업일지 만들기"
End Sub

' 제목 한 줄을 써요
Private Sub PutSection(w As Worksheet, r As Long, title As String)
    w.Cells(r, 1).Value = title
    w.Cells(r, 1).Font.Bold = True
    w.Cells(r, 1).Font.Size = 12
    w.Cells(r, 1).Font.Color = RGB(42, 70, 206)
End Sub

' 항목 이름과 내용을 한 줄에 써요
Private Sub PutRow(w As Worksheet, r As Long, label As String, v As Variant)
    w.Cells(r, 1).Value = label
    w.Cells(r, 2).Value = CStr(v)
    w.Cells(r, 1).Font.Bold = True
    w.Cells(r, 1).Interior.Color = RGB(238, 241, 251)
    w.Cells(r, 2).WrapText = True
    w.Range(w.Cells(r, 1), w.Cells(r, 2)).Borders.LineStyle = 1
End Sub
