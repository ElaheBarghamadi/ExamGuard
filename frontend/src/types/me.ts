export interface Me {
  id: string;
  email: string;
  full_name: string;
  role: "student" | "instructor" | "admin";
}
