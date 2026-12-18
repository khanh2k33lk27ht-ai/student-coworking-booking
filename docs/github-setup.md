# Đưa bộ khung lên GitHub
Chỉ áp dụng cho repository MỚI, TRỐNG thuộc nhóm. Nếu repo đã có code/commit, hãy clone và tích hợp trên nhánh riêng, không ghi đè.
1. Vào https://github.com/new, đặt student-coworking-booking, Public (theo lựa chọn của nhóm; mọi người có thể xem code/tài liệu, chỉ cộng tác viên có quyền ghi), không chọn tạo README/.gitignore/license để repo trống.
2. Giải nén ZIP, mở terminal ở thư mục chứa package.json. Sau khi kiểm tra bộ khung, chạy:
```bash
git init -b main
git add .
git commit -m "chore: initialize group 1 starter"
git remote add origin https://github.com/YOUR-OWNER/student-coworking-booking.git
git push -u origin main
git switch -c develop
git push -u origin develop
```
Thay YOUR-OWNER bằng owner repo thật. Đăng nhập GitHub qua trình quản lý thông tin xác thực của Git khi được yêu cầu. Tuyệt đối không dán token vào code/README.

Tạo 8 feature branch từ develop, ở Git Bash:
```bash
for branch in feature/tv1-auth feature/tv2-resources feature/tv3-discovery feature/tv4-booking feature/tv5-booking-management feature/tv6-check-in-out feature/tv7-maintenance feature/tv8-dashboard; do
  git branch "$branch" develop
  git push -u origin "$branch" || break
done
```
PowerShell:
```powershell
$branches = @('feature/tv1-auth','feature/tv2-resources','feature/tv3-discovery','feature/tv4-booking','feature/tv5-booking-management','feature/tv6-check-in-out','feature/tv7-maintenance','feature/tv8-dashboard')
foreach ($branch in $branches) {
  git branch $branch develop
  if ($LASTEXITCODE -ne 0) { break }
  git push -u origin $branch
  if ($LASTEXITCODE -ne 0) { break }
}
```
Chỉ chạy một lần. Nếu nhánh đã tồn tại, dừng và kiểm tra, không force push. Mời thành viên qua Settings → Collaborators / Access, chọn tài khoản của họ, đợi chấp nhận. Nếu gói/quyền hỗ trợ ruleset hoặc branch protection, yêu cầu PR/review cho main/develop; nếu không, tuân thủ quy ước nhóm.
TV4 clone/switch sau khi được mời:
```bash
git clone https://github.com/YOUR-OWNER/student-coworking-booking.git
cd student-coworking-booking
git switch --track origin/feature/tv4-booking
npm install
```
Các TV khác dùng nhánh tương ứng, không dùng chung thư mục máy.
